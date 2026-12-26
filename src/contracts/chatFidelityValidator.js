import fs from "node:fs/promises";
import { extractRequestedFieldsFromInstruction } from "./surfaceSpecValidator.js";
import { sanitizeText } from "../providers/types.js";

const GENERIC_TAGS = new Set([
  "chat",
  "workspace",
  "microforge",
  "surface-spec",
  "learning-lab",
  "snippet",
  "snippet-forge",
  "system",
  "mock",
  "validator"
]);

function compact(value) {
  return sanitizeText(String(value ?? "")).replace(/\s+/g, " ").trim();
}

function displayTerm(value) {
  return compact(value)
    .replace(/[_-]+/g, " ")
    .replace(/\bfields?\b/gi, "")
    .replace(/[.。]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeTerm(value) {
  return displayTerm(value)
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fieldAliases(term) {
  const normalized = normalizeTerm(term);
  const aliases = new Set([normalized]);
  const add = (value) => {
    const normalizedValue = normalizeTerm(value);
    if (normalizedValue) aliases.add(normalizedValue);
  };

  if (/\bname\b/.test(normalized)) {
    add("name");
    add("full name");
  }
  if (/\bphone\b|\btelephone\b|\bmobile\b|\bcell\b/.test(normalized)) {
    add("phone");
    add("phone number");
    add("telephone");
    add("mobile");
  }
  if (/\bemail\b/.test(normalized)) {
    add("email");
    add("email address");
  }
  if (/\bproperty\b.*\baddress\b|\baddress\b/.test(normalized)) {
    add("property address");
  }
  if (/\bselling\b.*\btimeline\b|\btimeline\b/.test(normalized)) {
    add("selling timeline");
  }
  if (/\bnotes?\b|\bcomments?\b|\bmessage\b/.test(normalized)) {
    add("notes");
    add("comments");
  }
  return [...aliases].filter(Boolean);
}

function cleanFieldSegment(segment) {
  return compact(segment)
    .replace(/\b(?:then|and then|to)\s+(?:produce|create|generate|send|show|render|return)\b.*$/i, "")
    .replace(/\b(?:then|and then)\b.*$/i, "")
    .replace(/\bfields?\b/gi, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .trim();
}

function fieldListFromSegment(segment) {
  const cleaned = cleanFieldSegment(segment)
    .replace(/\s*&\s*/g, ", ")
    .replace(/\s*\/\s*/g, ", ")
    .replace(/\s*;\s*/g, ", ")
    .replace(/\s*,\s*and\s+/gi, ", ")
    .replace(/\s+and\s+/gi, ", ");

  return cleaned
    .split(",")
    .map((part) => displayTerm(part))
    .filter((part) => {
      const normalized = normalizeTerm(part);
      if (!normalized) return false;
      const wordCount = normalized.split(" ").length;
      if (wordCount > 5) return false;
      return !/\b(?:validator|validation|input|data|criteria|integrity|form|forms|lead|capture|receipt|review|artifact|example|summary|concept)\b/.test(normalized);
    });
}

function requestTextFromCard(card) {
  const summary = compact(card.summary || "");
  const requestMatch = summary.match(/\bRequest:\s*(.+?)(?:\bExample summary:|$)/i);
  return requestMatch?.[1]
    ? { text: compact(requestMatch[1]), explicit: true }
    : { text: "", explicit: false };
}

export function extractExplicitFieldNamesFromText(text) {
  const source = compact(text);
  if (!source) return [];
  const direct = extractRequestedFieldsFromInstruction(source).map((field) => field.label);
  const patterns = [
    /\bvalidator\s+for\s+([^.;\n]+)/gi,
    /\bvalidat(?:e|es|ing)\s+([^.;\n]+)/gi,
    /\bfields?\s*(?:include|including|for|:)\s*([^.;\n]+)/gi,
    /\bfor\s+([^.;\n]+?)\s+fields?\b/gi
  ];
  const loose = [];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      loose.push(...fieldListFromSegment(match[1]));
    }
  }
  return uniqueTerms([...direct, ...loose]);
}

function uniqueTerms(terms) {
  const seen = new Set();
  const result = [];
  for (const term of terms.map(displayTerm).filter(Boolean)) {
    const normalized = normalizeTerm(term);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(term);
  }
  return result;
}

async function readJsonArtifact(card) {
  if (!card?.artifact_path || !String(card.artifact_path).endsWith(".json")) return null;
  try {
    return JSON.parse(await fs.readFile(card.artifact_path, "utf8"));
  } catch {
    return null;
  }
}

async function readTextArtifact(card, maxChars = 12000) {
  if (!card?.artifact_path) return "";
  try {
    const text = await fs.readFile(card.artifact_path, "utf8");
    return text.slice(0, maxChars);
  } catch {
    return "";
  }
}

function makeTerm(term, card, kind, aliases = null) {
  const display = displayTerm(term);
  const normalized = normalizeTerm(display);
  if (!display || !normalized) return null;
  return {
    term: display,
    normalized,
    aliases: aliases || fieldAliases(display),
    source_card_id: card.card_id || null,
    source_mode: card.mode || null,
    kind,
    required: true
  };
}

function termsFromTags(card) {
  const terms = [];
  for (const tag of Array.isArray(card.tags) ? card.tags : []) {
    const normalized = normalizeTerm(tag);
    if (!normalized || GENERIC_TAGS.has(normalized)) continue;
    if (/^(php|javascript|typescript|css|json)$/.test(normalized)) {
      terms.push(makeTerm(tag, card, "language", [normalized]));
    }
  }
  return terms.filter(Boolean);
}

async function termsFromLearningLabCard(card) {
  const request = requestTextFromCard(card);
  const fields = request.explicit ? extractExplicitFieldNamesFromText(request.text) : [];
  const terms = fields.map((field) => makeTerm(field, card, "field")).filter(Boolean);
  if (card.language) terms.push(makeTerm(card.language, card, "language", [normalizeTerm(card.language)]));
  if (/\bvalidator\b/i.test(`${card.title || ""} ${card.summary || ""}`)) {
    terms.push(makeTerm("validator", card, "concept", ["validator"]));
  }
  return [...terms, ...termsFromTags(card)];
}

function fieldsFromSurfaceSummary(card) {
  const summary = compact(card.summary || "");
  const match = summary.match(/\bFields:\s*(.+?)(?:\s+Sections:|\s+Actions:|$)/i);
  return match?.[1] ? fieldListFromSegment(match[1]) : [];
}

async function termsFromSurfaceSpecCard(card) {
  const spec = await readJsonArtifact(card);
  const fields = [];
  if (Array.isArray(spec?.fields)) {
    for (const field of spec.fields) {
      const display = field.label || field.name || field.storage_key;
      if (!display) continue;
      fields.push({
        display,
        aliases: uniqueTerms([field.label, field.name, field.storage_key]).map(normalizeTerm)
      });
    }
  }
  for (const field of fieldsFromSurfaceSummary(card)) {
    fields.push({ display: field, aliases: fieldAliases(field) });
  }
  return fields
    .map((field) => makeTerm(field.display, card, "field", field.aliases?.length ? field.aliases : null))
    .filter(Boolean);
}

async function termsFromSnippetCard(card) {
  const terms = [];
  if (card.language) terms.push(makeTerm(card.language, card, "language", [normalizeTerm(card.language)]));
  const text = await readTextArtifact(card, 8000);
  const functionMatch = text.match(/\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
  if (functionMatch?.[1]) terms.push(makeTerm(functionMatch[1], card, "function", [normalizeTerm(functionMatch[1])]));
  return terms;
}

export async function extractMustMentionTermsFromContextCards(cards = []) {
  const all = [];
  for (const card of cards.filter((item) => item?.safe_for_context !== false)) {
    if (card.mode === "learning-lab") all.push(...await termsFromLearningLabCard(card));
    if (card.mode === "surface-spec") all.push(...await termsFromSurfaceSpecCard(card));
    if (card.mode === "snippet-forge") all.push(...await termsFromSnippetCard(card));
  }

  const seen = new Set();
  const result = [];
  for (const term of all) {
    if (!term?.normalized || seen.has(term.normalized)) continue;
    seen.add(term.normalized);
    result.push(term);
  }
  return result;
}

function answerMentionsTerm(answer, term) {
  const normalizedAnswer = ` ${normalizeTerm(answer)} `;
  return (term.aliases?.length ? term.aliases : [term.normalized]).some((alias) => {
    const normalizedAlias = normalizeTerm(alias);
    return normalizedAlias && normalizedAnswer.includes(` ${normalizedAlias} `);
  });
}

function wordCount(value) {
  return normalizeTerm(value).split(/\s+/).filter(Boolean).length;
}

export async function validateChatAnswerFidelity({
  originalUserMessage = "",
  retrievedContextCards = [],
  chatAnswer = "",
  mustMentionTerms = null
}) {
  const requiredTerms = Array.isArray(mustMentionTerms)
    ? mustMentionTerms
    : await extractMustMentionTermsFromContextCards(retrievedContextCards);
  const missingTerms = requiredTerms
    .filter((term) => !answerMentionsTerm(chatAnswer, term))
    .map((term) => term.term);
  const warnings = [];
  if (requiredTerms.length >= 4 && wordCount(chatAnswer) < Math.max(24, requiredTerms.length * 4)) {
    warnings.push("terse_answer");
  }
  if (retrievedContextCards.length && /\b(no|not enough|without)\s+(?:context|information|details)\b/i.test(chatAnswer)) {
    warnings.push("claims_context_missing");
  }
  if (requiredTerms.length && wordCount(chatAnswer) < 12) {
    warnings.push("generic_answer");
  }
  if (/\bplain english\b/i.test(originalUserMessage) && /```|<\?php\b|\bfunction\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/.test(chatAnswer)) {
    warnings.push("plain_english_requested_but_code_included");
  }

  return {
    ok: missingTerms.length === 0,
    status: missingTerms.length === 0 ? "passed" : "failed",
    originalUserMessage: compact(originalUserMessage),
    requiredTerms,
    missingTerms,
    warnings
  };
}

export function formatMustMentionTerms(terms = []) {
  return uniqueTerms(terms.map((term) => term.term || term));
}
