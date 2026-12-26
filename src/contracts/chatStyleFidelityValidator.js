import { formatMustMentionTerms } from "./chatFidelityValidator.js";

function compact(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function wordCount(value) {
  return compact(value).split(/\s+/).filter(Boolean).length;
}

export function requestedChatStyles(message = "") {
  const text = String(message || "").toLowerCase();
  const styles = [];
  if (/\bplain english\b|\bplain-language\b|\bin simple terms\b/.test(text)) styles.push("plain_english");
  if (/\bno code\b|\bwithout code\b|\bdon't include code\b|\bdo not include code\b/.test(text)) styles.push("no_code");
  if (/\bshort answer\b|\bbriefly\b|\bconcise(?:ly)?\b|\btldr\b|\btl;dr\b/.test(text)) styles.push("short_answer");
  if (/\bstep[-\s]?by[-\s]?step\b|\bsteps?\b/.test(text)) styles.push("step_by_step");
  if (/\beli5\b|\bexplain like i'?m five\b/.test(text)) styles.push("eli5");
  return [...new Set(styles)];
}

function hasCodeBlock(answer) {
  return /```|<\?php\b|\bfunction\s+[A-Za-z_][A-Za-z0-9_]*\s*\(|\$[A-Za-z_][A-Za-z0-9_]*\s*=|\bconst\s+[A-Za-z_][A-Za-z0-9_]*\s*=/.test(answer);
}

export function validateChatStyleFidelity({
  originalUserMessage = "",
  chatAnswer = "",
  mustMentionTerms = []
}) {
  const styles = requestedChatStyles(originalUserMessage);
  const applies = styles.length > 0;
  const violations = [];
  const warnings = [];
  const answer = String(chatAnswer || "");

  if ((styles.includes("plain_english") || styles.includes("no_code")) && hasCodeBlock(answer)) {
    violations.push("code_in_plain_english_answer");
  }
  if (styles.includes("short_answer") && wordCount(answer) > 140) {
    warnings.push("short_answer_requested_but_answer_long");
  }
  if (styles.includes("step_by_step") && !/(^|\n)\s*(?:[-*]|\d+\.)\s+/m.test(answer)) {
    warnings.push("step_by_step_requested_but_no_steps_detected");
  }
  if (styles.includes("eli5") && hasCodeBlock(answer)) {
    warnings.push("eli5_requested_but_code_included");
  }

  return {
    applies,
    ok: violations.length === 0,
    status: violations.length === 0 ? "passed" : "failed",
    requestedStyles: styles,
    requiredTerms: formatMustMentionTerms(mustMentionTerms),
    violations,
    warnings
  };
}
