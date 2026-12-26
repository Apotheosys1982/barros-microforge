import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./registryLoader.js";
import { sanitizeText } from "../providers/types.js";

const GUIDE_PATH = path.join(PROJECT_ROOT, "application-layer", "education", "microforge-user-guide.v1.json");
const GUIDE_CACHE_TTL_MS = 30_000;
let guideCache = null;
let guideExpiresAt = 0;

function compact(value, maxChars = 1200) {
  const text = sanitizeText(String(value ?? "")).replace(/\s+/g, " ").trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}...` : text;
}

export async function loadUserEducationGuide() {
  if (guideCache && guideExpiresAt > Date.now()) return guideCache;
  guideCache = JSON.parse(await fs.readFile(GUIDE_PATH, "utf8"));
  guideExpiresAt = Date.now() + GUIDE_CACHE_TTL_MS;
  return guideCache;
}

export function classifyUserEducationIntent(question = "") {
  const text = String(question || "");
  if (/\b(what\s+model|which\s+model|what\s+am\s+i\s+(talking|speaking|interacting)|who\s+am\s+i\s+talking|which\s+provider|what\s+provider)\b/i.test(text)) {
    return "current_runtime";
  }
  if (
    /\b(rag|retrieval[-\s]?augmented|langchain|vector\s*(database|db|store)|embedding|embeddings)\b/i.test(text) ||
    (/\b(compare|comparison|different|versus|vs\.?|why)\b/i.test(text) && /\b(traditional|proprietary|frontier|cloud\s+model|chatgpt)\b/i.test(text))
  ) {
    return "comparison";
  }
  if (/\b(private|privacy|proprietary|confidential|data\s+(leave|leaving|sent)|remote\s+server|cloud\s+cost|expensive|afford|budget|pay\s+for)\b/i.test(text)) {
    return "privacy_and_cost";
  }
  if (/\b(application\s+layer|app\s+layer|how\s+(does|do)\s+(this\s+)?(app|system)|how\s+does\s+it\s+work|architecture|first\s+principles|under\s+the\s+hood|routing\s+layer)\b/i.test(text)) {
    return "architecture";
  }
  if (/\b(what\s+is\s+(this|microforge)|what\s+is\s+it\s+used\s+for|why\s+(was|is)\s+(this\s+)?built|use\s+cases?|who\s+is\s+this\s+for|non[-\s]?technical|explain\s+like)\b/i.test(text)) {
    return "orientation";
  }
  if (/\b(trust|truth|accurate|hallucinat|wrong|proof|evidence|authority|guarantee|adversarial|grill|challenge)\b/i.test(text)) {
    return "trust_and_limits";
  }
  if (/\b(receipt|artifact|context\s+cache|memory|worker|provider|validator|surface\s*spec|compiler|mode|local|cloud|gateway)\b/i.test(text)) {
    return "operational_concept";
  }
  return null;
}

function selectedRuntime(task, providerStatuses = {}) {
  const provider = String(task?.preferred_provider || "auto");
  const status = providerStatuses?.[provider] || {};
  const model = task?.preferred_model || status.model || "provider default";
  const displayName = status.displayName || provider;
  const availability = status.canRun === true ? "available" : status.canRun === false ? "not currently available" : "status not checked";
  return { provider, model, displayName, availability };
}

function comparisonSection(guide, question) {
  const text = String(question || "").toLowerCase();
  const sections = [];
  if (/\btraditional|directly to one model|ordinary ai\b/.test(text)) sections.push("Traditional AI setup: " + guide.comparisons.traditionalAi);
  if (/\bproprietary|frontier|cloud\s+model|chatgpt\b/.test(text)) sections.push("Proprietary or frontier cloud model: " + guide.comparisons.frontierCloud);
  if (/\brag\b|retrieval[-\s]?augmented/.test(text)) sections.push(`RAG: ${guide.comparisons.rag}`);
  if (/langchain/.test(text)) sections.push(`LangChain: ${guide.comparisons.langchain}`);
  if (/vector|embedding/.test(text)) sections.push(`Vector database: ${guide.comparisons.vectorDatabase}`);
  return sections.length ? sections : Object.entries(guide.comparisons).map(([key, value]) => `${key}: ${value}`);
}

export async function buildUserEducationGrounding({ question = "", task = {}, providerStatuses = {} } = {}) {
  const intent = classifyUserEducationIntent(question);
  if (!intent) return null;
  const guide = await loadUserEducationGuide();
  const runtime = selectedRuntime(task, providerStatuses);
  const lines = [
    "User-facing MicroForge explanation layer:",
    `Audience: ${guide.audience}.`,
    `Explanation intent: ${intent}.`,
    "Answer this as a patient product guide, not as a generic AI textbook.",
    "Start with a direct plain-English answer. Then explain the relevant mechanism, tradeoff, and concrete example.",
    "Do not assume the user knows what a model, router, registry, validator, receipt, RAG system, or vector database is.",
    "Do not hide behind words such as secure, intelligent, scalable, or local without explaining what they mean here.",
    "",
    `Current selected route: provider=${runtime.provider}; model=${runtime.model}; provider label=${runtime.displayName}; availability=${runtime.availability}.`,
    "If the question asks what model or provider is running, state this route explicitly and distinguish the model from the routing gateway.",
    "",
    `What MicroForge is: ${guide.identity}`,
    `Why it exists: ${guide.whyItExists}`,
    "",
    "Core explanation facts:",
    ...guide.firstPrinciples.map((item) => `- ${item}`)
  ];

  if (["architecture", "orientation", "operational_concept", "trust_and_limits"].includes(intent)) {
    lines.push("", `How a request moves: ${guide.requestFlow.join(" ")}`);
    lines.push(`Application layer: ${guide.applicationLayer}`);
    lines.push(`Routing layer: ${guide.router}`);
    lines.push(`Validation: ${guide.validator}`);
    lines.push(`Proof: ${guide.proof}`);
    lines.push(`Context cache: ${guide.contextCache}`);
  }
  if (intent === "privacy_and_cost" || intent === "orientation" || intent === "trust_and_limits") {
    lines.push("", `Local versus cloud: ${guide.localAndCloud}`, `Privacy and cost: ${guide.privacyAndCost}`);
  }
  if (intent === "comparison") {
    if (/\btraditional|directly to one model|ordinary ai\b/.test(text)) required.push({ term: "traditional AI setup", patterns: [/\btraditional|directly to one model|ordinary ai\b/i] });
    if (/\bproprietary|frontier|cloud\s+model|chatgpt\b/.test(text)) required.push({ term: "proprietary or frontier cloud model", patterns: [/\bproprietary|frontier|cloud\s+model|chatgpt\b/i] });
    lines.push("", "Comparison facts:", ...comparisonSection(guide, question).map((item) => `- ${item}`));
  }
  if (intent === "current_runtime") {
    lines.push("", "Runtime identity rule:", "- The model is the worker generating the response.", "- The provider is the service or local runtime supplying that model.", "- A gateway such as OmniRoute or 9Router is a route to an upstream provider and may involve cloud transit.", "- Never describe a gateway as the model itself.");
  }
  lines.push("", "Teaching and trust rules:", ...guide.answerRules.map((rule) => `- ${rule}`));
  return {
    guideVersion: guide.schemaVersion,
    intent,
    selectedProvider: runtime.provider,
    selectedProviderLabel: runtime.displayName,
    selectedModel: runtime.model,
    availability: runtime.availability,
    digest: lines.join("\n")
  };
}

function normalizedAnswer(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^a-z0-9_:/.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function answerHas(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

function addMissing(missingTerms, text, term, patterns) {
  if (!answerHas(text, patterns)) missingTerms.push(term);
}

function runtimeTerm(value) {
  const normalized = normalizedAnswer(value);
  return normalized && !["auto", "provider default", "status not checked"].includes(normalized)
    ? normalized
    : null;
}

function escapedRegExp(value) {
  return value.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
}

function questionNeedsArchitectureFacts(question = "") {
  return /\b(application[- ]layer|app[- ]layer|routing[- ]layer|how does (this )?(app|system)|under the hood|first principles|difference between)\b/i.test(String(question || ""));
}

function educationRequiredFacts({ intent, question, education }) {
  const required = [];
  const text = String(question || "").toLowerCase();
  const selectedProvider = runtimeTerm(education?.selectedProvider);
  const selectedModel = runtimeTerm(education?.selectedModel);

  if (intent === "current_runtime") {
    if (selectedModel) required.push({ term: selectedModel, patterns: [new RegExp(escapedRegExp(selectedModel), "i")] });
    else required.push({ term: "selected model", patterns: [/\b(model|worker)\b/i] });
    if (selectedProvider && selectedProvider !== "auto") {
      required.push({ term: selectedProvider, patterns: [new RegExp(escapedRegExp(selectedProvider), "i")] });
    } else {
      required.push({ term: "provider", patterns: [/\bprovider\b/i] });
    }
    required.push({ term: "routing gateway distinction", patterns: [/\b(gateway|routing gateway|router)\b/i] });
    return required;
  }

  required.push(
    { term: "application layer", patterns: [/\bapplication[- ]layer\b/i] },
    { term: "routing layer", patterns: [/\b(routing[- ]layer|router|routing)\b/i] },
    { term: "worker", patterns: [/\b(worker|model)\b/i] },
    { term: "validator", patterns: [/\b(validat(?:or|ion)|quality gate)\b/i] },
    { term: "receipt", patterns: [/\breceipt(s)?\b/i] }
  );

  if (intent === "architecture" || questionNeedsArchitectureFacts(question)) {
    required.push(
      { term: "application-layer authority", patterns: [/\b(rulebook|operational authority|defines? (the )?(known )?(objects|rules|policies)|canonical (objects|rules)|source of truth)\b/i] },
      { term: "routing dispatch", patterns: [/\b(dispatch|chooses?|selects?|sends?|destination|provider)\b/i] }
    );
  }
  if (intent === "orientation") {
    required.push({ term: "local", patterns: [/\blocal\b/i] });
  }
  if (intent === "privacy_and_cost") {
    required.push(
      { term: "local", patterns: [/\blocal\b/i] },
      { term: "cloud", patterns: [/\bcloud\b|remote service/i] },
      { term: "privacy", patterns: [/\bprivacy|data leave|stay on (the )?machine|remote/i] },
      { term: "cost", patterns: [/\bcost|spend|spending|price|pay|expense/i] },
      { term: "no absolute guarantee", patterns: [/\b(can|may|could|must|depends|not guaranteed|does not guarantee|avoid|select)\b/i] }
    );
  }
  if (intent === "comparison") {
    if (/\brag\b|retrieval[- ]augmented/i.test(text)) required.push({ term: "RAG", patterns: [/\brag\b|retrieval[- ]augmented/i] });
    if (/\blangchain\b/i.test(text)) required.push({ term: "LangChain", patterns: [/\blangchain\b/i] });
    if (/\bvector|embedding/i.test(text)) required.push({ term: "vector database", patterns: [/\bvector|embedding/i] });
    required.push({ term: "different layer or technique", patterns: [/\b(layer|technique|role|part|fit together|works with|complement)\b/i] });
  }
  if (intent === "trust_and_limits") {
    required.push({ term: "authority or source of truth", patterns: [/\b(authority|source of truth|evidence|proof)\b/i] });
  }
  return required;
}

export function validateUserEducationAnswer({ question = "", answer = "", education = null } = {}) {
  if (!education?.intent) return { applies: false, ok: true, status: "skipped", missingTerms: [], warnings: [], violations: [] };
  const text = normalizedAnswer(answer);
  const missingTerms = [];
  const warnings = [];
  const violations = [];
  const required = educationRequiredFacts({ intent: education.intent, question, education });

  addMissing(missingTerms, text, "MicroForge", [/\bmicroforge\b/i]);
  for (const requirement of required) {
    if (!answerHas(text, requirement.patterns)) missingTerms.push(requirement.term);
  }

  if ((education.intent === "architecture" || questionNeedsArchitectureFacts(question)) && /routing layer (provides|is) (a )?(structured )?(map|framework|system)/i.test(text)) {
    violations.push("describes routing as a generic map instead of a dispatch decision");
  }
  if (/\b(application|routing) layer (is|does) (just )?(a )?(database|map|framework)\b/i.test(text)) {
    violations.push("collapses a MicroForge layer into a generic software label");
  }
  if (/\b(always|guaranteed|100%|never leaves|zero cost|completely private)\b/i.test(text)) {
    violations.push("makes an absolute privacy, cost, or reliability promise");
  }
  if (text.length < 180) warnings.push("answer is too terse for an explanatory application-layer question");
  if (/\b(ui|frontend|backend|database|api)\b/i.test(text) && !/\b(microforge|application[- ]layer|receipt|validator)\b/i.test(text)) {
    violations.push("uses generic software architecture filler without MicroForge facts");
  }

  return {
    applies: true,
    ok: missingTerms.length === 0 && violations.length === 0,
    status: missingTerms.length === 0 && violations.length === 0 ? "passed" : "failed",
    intent: education.intent,
    requiredTerms: required.map((item) => item.term),
    missingTerms: [...new Set(missingTerms)],
    warnings,
    violations
  };
}

function selectedRouteSentence(education) {
  const model = education?.selectedModel || "the selected worker model";
  const provider = education?.selectedProviderLabel || education?.selectedProvider || "the selected provider";
  const availability = education?.availability ? " Its current status is " + education.availability + "." : "";
  return "For this run, the model is " + model + ", supplied through " + provider + "." + availability;
}

export async function buildDeterministicEducationAnswer({ question = "", education = null } = {}) {
  const guide = await loadUserEducationGuide();
  const intent = education?.intent || classifyUserEducationIntent(question) || "orientation";
  const lines = [
    "MicroForge is a local AI operator console, not an AI model. It helps a person choose a worker, give it a bounded task, check the result, and keep a record of what happened.",
    selectedRouteSentence(education),
    "",
    "How it works:",
    "1. You ask a question or request a task.",
    "2. The application layer acts as the rulebook: it defines the workers, providers, policies, modes, validators, artifacts, receipts, and evidence boundaries MicroForge knows about.",
    "3. The routing layer acts as the dispatcher: it chooses the selected provider or gateway and sends the request to the worker.",
    "4. The worker generates an answer or artifact.",
    "5. A validator checks important outputs, while the artifact shows the result and the receipt records what ran, where it ran, and whether it passed."
  ];

  if (["orientation", "architecture", "privacy_and_cost", "comparison", "trust_and_limits", "operational_concept"].includes(intent)) {
    lines.push("", "Why this matters: " + guide.whyItExists);
  }
  if (intent === "architecture" || questionNeedsArchitectureFacts(question)) {
    lines.push("", "Application layer versus routing layer:", "- Application layer: " + guide.applicationLayer, "- Routing layer: " + guide.router);
  }
  if (intent === "privacy_and_cost") {
    lines.push("", "Local versus cloud: " + guide.localAndCloud, "Privacy and cost: " + guide.privacyAndCost);
  }
  if (intent === "comparison") {
    lines.push("", "How this relates to common AI building blocks:");
    const questionText = question.toLowerCase();
    if (/\btraditional|directly to one model|ordinary ai\b/.test(questionText)) lines.push("- Traditional AI setup: " + guide.comparisons.traditionalAi);
    if (/\bproprietary|frontier|cloud\s+model|chatgpt\b/.test(questionText)) lines.push("- Proprietary or frontier cloud model: " + guide.comparisons.frontierCloud);
    if (/\brag\b|retrieval[- ]augmented/i.test(questionText)) lines.push("- RAG: " + guide.comparisons.rag);
    if (/\blangchain\b/i.test(questionText)) lines.push("- LangChain: " + guide.comparisons.langchain);
    if (/\bvector|embedding/i.test(questionText)) lines.push("- Vector database: " + guide.comparisons.vectorDatabase);
  }
  lines.push("", "The important boundary is this: the model writes the draft, but the application layer, validators, artifacts, and receipts provide the structure for deciding what the system can claim and what a person can inspect.");
  return lines.join("\n");
}

export function buildUserEducationRepairInstruction(fidelityResult) {
  const missing = fidelityResult?.missingTerms?.length ? fidelityResult.missingTerms.join(", ") : "the required MicroForge definitions";
  const violations = fidelityResult?.violations?.length ? " Problems detected: " + fidelityResult.violations.join("; ") + "." : "";
  return [
    "Your previous answer failed MicroForge's user-facing explanation check.",
    "Missing or unclear facts: " + missing + "." + violations,
    "Rewrite the answer for a non-technical user, starting with a direct one-sentence answer.",
    "Name the selected model and provider when the question asks what is running.",
    "Clearly distinguish the application layer as the operational rulebook and authority from the routing layer as the dispatcher that chooses a destination.",
    "Explain privacy, cost, and accuracy with qualified language; do not make absolute promises.",
    "Use MicroForge facts supplied in the context. Do not use generic software-architecture filler. Return the answer only."
  ].join(" ");
}
