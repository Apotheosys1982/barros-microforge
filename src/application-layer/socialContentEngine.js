import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./registryLoader.js";
import { runTask } from "../router.js";
import { normalizeProviderName, sanitizeText } from "../providers/types.js";

const SOCIAL_ROOT = path.join(PROJECT_ROOT, "application-layer", "social-content");
const STATE_ROOT = path.join(SOCIAL_ROOT, "state");
const OUTPUT_ROOT = path.join(PROJECT_ROOT, "scratch", "outputs", "social-content");
const RECEIPT_ROOT = path.join(PROJECT_ROOT, "receipts", "social-content");
const DOCTRINE_PATH = path.join(SOCIAL_ROOT, "editorial-doctrine.v1.json");
const AUDIENCE_PATH = path.join(SOCIAL_ROOT, "audience-state.v1.json");
const CONCEPTS_PATH = path.join(SOCIAL_ROOT, "architecture-concepts.v1.json");
const CORPUS_PATH = path.join(SOCIAL_ROOT, "source-corpus.v1.json");
const LEDGER_PATH = path.join(STATE_ROOT, "publication-ledger.v1.json");
const GUIDANCE_PATH = path.join(SOCIAL_ROOT, "capability-guidance.v1.json");
const LEARNING_LOG_PATH = path.join(STATE_ROOT, "learning-log.v1.jsonl");
const METRICS_PATH = path.join(STATE_ROOT, "generation-metrics.v1.json");
const FAILURE_EXAMPLE_ROOT = path.join(STATE_ROOT, "failure-examples");
export const SOCIAL_ENGINE_COMMAND = "@@MicroForgeSocialEngine GenerateNextCanonicalPost";
const NARRATIVE_STAGES = ["recognition", "reframing", "architectural discovery", "proof", "business translation", "authority", "invitation"];

const CANDIDATE_BLUEPRINTS = [
  {
    id: "owner-bottleneck-application-layer",
    pain: "owner bottlenecks",
    truth: "The owner is being used as the company's live operating manual.",
    concept: "application_layer",
    shape: "ordinary moment -> hidden cost -> realization",
    scenario: "An employee sends the owner a question the owner has answered three times this week.",
    conventionalFix: "buying another chat subscription or telling everyone to search harder",
    consequence: "less repeated explanation and more knowledge available at the point of work",
    evidence: "I encoded operating objects, policies, and authority boundaries in a versioned application layer and tested the explanation path against the actual registry.",
    cta: "If your business still depends on one person answering the same questions, reply workflow and I will send the audit outline.",
    question: "Which decision in your business still has to pass through one person's head before work can continue?"
  },
  {
    id: "repeated-explanation-routing-layer",
    pain: "repeated explanation",
    truth: "The problem is not that people refuse to learn; the right work rule is not reaching them when they need it.",
    concept: "routing_layer",
    shape: "repeated frustration -> failed conventional fix -> structural truth",
    scenario: "A manager keeps forwarding the same explanation because each person asks the question in a different place.",
    conventionalFix: "writing a longer document and hoping everyone finds the right section",
    consequence: "clearer handoffs and less time spent acting as a human search engine",
    evidence: "I separated routing decisions from application authority so a request can be dispatched without pretending the dispatcher is the source of truth.",
    cta: "If repeated questions are slowing down your operation, reply workflow and I will send the audit outline.",
    question: "Where do repeated questions appear because the answer is not available at the point of work?"
  },
  {
    id: "inconsistent-output-worker-layer",
    pain: "inconsistent employee output",
    truth: "Inconsistency often comes from assigning one vague process to people with different strengths and no bounded work contract.",
    concept: "worker_layer",
    shape: "business story -> contradiction -> lesson",
    scenario: "Two people complete the same routine and return two different versions of what the business meant.",
    conventionalFix: "hire a bigger tool or ask everyone to be more careful",
    consequence: "more repeatable bounded work without pretending every worker has the same strengths",
    evidence: "I registered workers with explicit roles, safe modes, and provider relationships so the worker can be changed without rewriting the operating intent.",
    cta: "If your team keeps reinventing the same task, reply workflow and I will send the audit outline.",
    question: "Which recurring task produces different answers depending on who happens to handle it?"
  },
  {
    id: "privacy-exposure-local-inference",
    pain: "privacy exposure",
    truth: "Privacy is a routing decision, not a label attached to an AI product.",
    concept: "local_inference",
    shape: "comparison -> consequence -> architectural explanation",
    scenario: "A business owner hesitates to use AI because every useful document feels like it has to leave the office.",
    conventionalFix: "trusting a vendor badge or assuming a local dashboard means local data",
    consequence: "clearer privacy boundaries and deliberate choices about what may leave the machine",
    evidence: "I made local workers, cloud providers, and gateways visible as different routes and kept cloud completion behind explicit selection.",
    cta: "If you need to sort local AI from cloud exposure in a real workflow, reply workflow and I will send the audit outline.",
    question: "Which part of your operation would you protect first if you could choose exactly where the work ran?"
  },
  {
    id: "subscription-sprawl-model-files",
    pain: "expensive subscription sprawl",
    truth: "A stack of subscriptions does not create a repeatable operating process by itself.",
    concept: "model_files",
    shape: "unexpected expense -> root cause -> owned alternative",
    scenario: "A small team adds another AI subscription because the last one forgot how the team wanted a recurring task handled.",
    conventionalFix: "buying another general-purpose tool",
    consequence: "more ownership over repeatable worker behavior and less dependence on one vendor interface",
    evidence: "I turned worker identity and runtime posture into explicit model files instead of leaving the process hidden inside a conversation.",
    cta: "If your AI budget keeps growing faster than your operating clarity, reply workflow and I will send the audit outline.",
    question: "Which subscription are you paying for because it remembers a process nobody has actually documented?"
  },
  {
    id: "knowledge-trapped-operational-grounding",
    pain: "lost institutional knowledge",
    truth: "Knowledge is not useful to the business if the worker cannot reach the verified rule when the decision is being made.",
    concept: "operational_grounding",
    shape: "before state -> realization -> after state",
    scenario: "A senior employee leaves and everyone discovers that the real process was hidden in explanations, chat threads, and memory.",
    conventionalFix: "asking someone to write a giant manual after the fact",
    consequence: "more reliable access to the rules that actually govern work",
    evidence: "I created a source-bound application-layer digest that separates verified operating facts from a model's general memory.",
    cta: "If important decisions still live in scattered explanations, reply workflow and I will send the audit outline.",
    question: "What part of your business would become hardest to repeat if one experienced person stopped answering questions tomorrow?"
  },
  {
    id: "manual-review-validation-layer",
    pain: "manual quality review",
    truth: "Fluent output is not the same thing as a result that satisfies the business request.",
    concept: "validation_layer",
    shape: "operational failure -> mistaken diagnosis -> better mental model",
    scenario: "A team receives a polished answer and only later discovers that one required detail was missing.",
    conventionalFix: "asking the model to sound more confident or manually rereading everything",
    consequence: "bounded tasks become easier to check and failures become easier to diagnose",
    evidence: "I added contract validation, request-fidelity checks, repair attempts, and deterministic fallback when a generated explanation drops required facts.",
    cta: "If your team spends too much time checking whether an answer actually followed the request, reply workflow and I will send the audit outline.",
    question: "Which output looks finished until someone notices that it missed the one detail that mattered?"
  },
  {
    id: "disconnected-tools-shared-control-surface",
    pain: "disconnected tools",
    truth: "The cost is not only switching tools; it is losing the state of the work between them.",
    concept: "shared_control_surface",
    shape: "human bottleneck -> systems diagnosis -> reusable capability",
    scenario: "A person jumps between chat, a terminal, a model dashboard, a receipt, and a document just to answer one operational question.",
    conventionalFix: "adding another dashboard that shows the same disconnected statuses",
    consequence: "one operator boundary can expose work, health, receipts, and execution without hiding what happened",
    evidence: "I connected chat, task modes, context, receipts, health, and a real PTY terminal through one localhost bridge and desktop shell.",
    cta: "If your team is losing time between tools instead of doing the work, reply workflow and I will send the audit outline.",
    question: "Where does your team lose the most context when work moves from one tool to another?"
  },
  {
    id: "context-rebuilding-context-cache",
    pain: "context rebuilding",
    truth: "Memory becomes useful when it helps continue work without pretending a summary is the original record.",
    concept: "context_cache",
    shape: "ordinary moment -> hidden cost -> realization",
    scenario: "Every new conversation begins with someone rebuilding the same background from old files and chat history.",
    conventionalFix: "pasting more and more history into every new request",
    consequence: "less repeated setup while keeping exact artifacts and receipts as the authority",
    evidence: "I added compact context cards with search, artifact pointers, receipt pointers, pruning, compaction, and health checks.",
    cta: "If your team keeps re-explaining the same project before useful work can start, reply workflow and I will send the audit outline.",
    question: "What background does your team reconstruct over and over before anyone can make a decision?"
  },
  {
    id: "inability-to-trace-decisions-receipt-system",
    pain: "inability to trace decisions",
    truth: "A result is not operationally useful if nobody can tell what ran, where it ran, or whether it passed.",
    concept: "receipt_system",
    shape: "comparison -> consequence -> architectural explanation",
    scenario: "Someone asks why a document, answer, or generated surface looks the way it does and the only response is, 'I think the AI made it.'",
    conventionalFix: "trusting a chat transcript or taking another screenshot",
    consequence: "clearer review, easier handoff, and a stronger record of how work moved",
    evidence: "I made receipts part of task, validation, export, compiler, terminal, and application-layer flows.",
    cta: "If your team cannot reconstruct how an important result was produced, reply workflow and I will send the audit outline.",
    question: "Which recurring decision would be easier to hand off if someone could inspect the work record instead of asking the original operator?"
  },
  {
    id: "rigid-software-compiler-layer",
    pain: "rigid software",
    truth: "Software becomes more useful when the business can describe the intended surface before the implementation details.",
    concept: "compiler_layer",
    shape: "before state -> realization -> after state",
    scenario: "A business owner knows the workflow they want but has to reshape the workflow around whatever software already exists.",
    conventionalFix: "changing the business process to fit another fixed interface",
    consequence: "approved business intent can become a concrete surface without skipping validation",
    evidence: "I connected structured SurfaceSpec output to validation, export, compiler input, artifacts, and receipts.",
    cta: "If your software keeps dictating how the business has to work, reply workflow and I will send the audit outline.",
    question: "Where are you changing the operation to fit the software instead of asking the software to fit the operation?"
  },
  {
    id: "knowledge-trapped-agent-harness",
    pain: "knowledge trapped in chat history",
    truth: "An agent becomes useful to a business when its tools, boundaries, source material, and proof are repeatable outside one conversation.",
    concept: "agent_harness",
    shape: "human bottleneck -> systems diagnosis -> reusable capability",
    scenario: "A person gets a good result once, then cannot reproduce it because the process lived inside a single chat.",
    conventionalFix: "saving the conversation and hoping the next attempt remembers the method",
    consequence: "successful work can become a bounded, inspectable routine",
    evidence: "I connected workspace doctrine, tools, writable scopes, validation, and receipts into a tested agent fixture flow.",
    cta: "If your best AI result still depends on one person's memory of the prompt, reply workflow and I will send the audit outline.",
    question: "Which successful AI-assisted task could your team not reproduce if the original conversation disappeared?"
  }
];

function slug(value) {
  return String(value || "social-post").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "social-post";
}

function timestamp() {
  return new Date().toISOString();
}

function compact(value, max = 800) {
  const text = sanitizeText(String(value || "")).replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max) + "..." : text;
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

async function readJsonl(filePath) {
  const text = await fs.readFile(filePath, "utf8").catch(() => "");
  return text.split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
}

async function appendJsonl(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, JSON.stringify(value) + "\n", "utf8");
}

function emptyMetrics() {
  return {
    schemaVersion: "microforge.social-generation-metrics.v1",
    generationAttempts: 0,
    providerDrafts: 0,
    providerDraftPasses: 0,
    providerDraftFailures: 0,
    providerFormatFailures: 0,
    providerErrors: 0,
    deterministicFallbacks: 0,
    acceptedDrafts: 0,
    ruleFailures: {},
    lastUpdatedAt: null
  };
}

function guidanceForValidationErrors(errors) {
  const guidance = [
    "Return only the post body.",
    "Do not add a title, labels, section headings, or a separate explanation.",
    "End with exactly one closing business question and no text after it."
  ];
  if ((errors || []).some((error) => error.includes("canonical architecture concept"))) {
    guidance.push("Use exactly the supplied canonical architecture concept; do not omit it or introduce another registered concept.");
  }
  return [...new Set(guidance)];
}

async function ensureSocialDirs() {
  await Promise.all([
    fs.mkdir(STATE_ROOT, { recursive: true }),
    fs.mkdir(OUTPUT_ROOT, { recursive: true }),
    fs.mkdir(RECEIPT_ROOT, { recursive: true }),
    fs.mkdir(FAILURE_EXAMPLE_ROOT, { recursive: true })
  ]);
}

function wordCount(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

function normalizeForComparison(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s?]/g, " ").replace(/\s+/g, " ").trim();
}

function firstSentence(text) {
  return String(text || "").split(/(?<=[.!?])\s+/)[0].trim();
}

function lastQuestion(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.trim()).filter((line) => line.includes("?"));
  const line = lines[lines.length - 1] || "";
  return line.slice(0, line.lastIndexOf("?") + 1).trim();
}

function selectCandidate({ audience, concepts, corpus, ledger }) {
  const usedPains = new Set((ledger.posts || []).map((post) => post.businessPain));
  const recentConcepts = new Set((ledger.posts || []).slice(-3).map((post) => post.architectureConcept));
  const usedCtas = new Set((ledger.posts || []).map((post) => normalizeForComparison(post.ctaText || post.ctaType)));
  const usedQuestions = new Set((ledger.posts || []).map((post) => normalizeForComparison(post.closingQuestion)));
  const recentShapes = new Set((ledger.posts || []).slice(-1).map((post) => post.narrativeShape));
  const conceptMap = new Map((concepts.concepts || []).map((concept) => [concept.id, concept]));
  const sourceMap = new Map((corpus.sources || []).map((source) => [source.id, source]));
  const stageIndex = Math.max(0, NARRATIVE_STAGES.indexOf(ledger.narrativeStage || audience.narrativeStage || "recognition"));
  const stage = NARRATIVE_STAGES[stageIndex] || "recognition";

  for (const blueprint of CANDIDATE_BLUEPRINTS) {
    const concept = conceptMap.get(blueprint.concept);
    if (
      !concept ||
      usedPains.has(blueprint.pain) ||
      recentConcepts.has(blueprint.concept) ||
      usedCtas.has(normalizeForComparison(blueprint.cta)) ||
      usedQuestions.has(normalizeForComparison(blueprint.question)) ||
      recentShapes.has(blueprint.shape)
    ) continue;
    const sources = (concept.sourceIds || []).map((id) => sourceMap.get(id)).filter(Boolean);
    return {
      ...blueprint,
      audience: ledger.activeAudience || audience.activeAudience,
      narrativeStage: stage,
      sequence: Number(ledger.nextSequence || 1),
      concept,
      sources,
      sourceIds: sources.map((source) => source.id)
    };
  }

  throw new Error("No unused social-content candidate remains. Review the publication ledger before generating another post.");
}

function sourceDigest(candidate) {
  return candidate.sources
    .flatMap((source) => source.facts.map((fact) => "- " + fact))
    .slice(0, 4)
    .join("\n");
}

function buildGenerationPrompt({ candidate, doctrine, guidance }) {
  const passingExamples = (guidance?.passingExamples || []).slice(0, 2).flatMap((example, index) => [
    "Example " + (index + 1) + ":",
    example
  ]);
  return [
    "Write one finished social post from the brief below.",
    "Write like John Barros: direct, observant, practical, firsthand, conversational, and confident without corporate polish.",
    "Start with the ordinary business moment. Do not start with AI or architecture.",
    "Use exactly one business truth and exactly one architecture concept.",
    "Use the supplied facts only. Do not invent results, customers, revenue, deployment, benchmarks, or guarantees.",
    "Do not mention the product name.",
    "Return only the post body: no title, labels, headings, markdown, bullets, commentary, or alternate versions.",
    "Write about 110 to 180 words in exactly 3 short paragraphs.",
    "Do not repeat the CTA, the analogy, or the business consequence.",
    "Use exactly 3 paragraphs with no labels: (1) business moment, failed obvious response, and business truth; (2) the one architecture concept, its plain meaning, one analogy, and concise implementation consequence; (3) the supplied CTA exactly once followed by the supplied closing question exactly once.",
    "Keep every paragraph compact. Do not add background, history, examples, or a second explanation.",
    "End immediately with the supplied closing question. Do not add anything after it.",
    "",
    "BRIEF",
    "Audience: " + candidate.audience,
    "Business pain: " + candidate.pain,
    "Business truth: " + candidate.truth,
    "Opening moment: " + candidate.scenario,
    "Obvious response to reframe: " + candidate.conventionalFix,
    "Architecture concept, use this exact wording once: " + candidate.concept.displayName,
    "Plain-language meaning: " + candidate.concept.businessTranslation,
    "Analogy: " + candidate.concept.analogy,
    "Implementation evidence: " + candidate.evidence,
    "Practical consequence: " + candidate.consequence,
    "CTA, use this exact wording once: " + candidate.cta,
    "Closing question, use this exact wording as the end of paragraph three: " + candidate.question,
    "Verified facts:",
    sourceDigest(candidate),
    "",
    "PASSING SHAPE EXAMPLES",
    ...passingExamples,
    "Do not mention, quote, combine, or reproduce the examples. They demonstrate shape only.",
    "",
    "Now write the concise post only. Stop immediately after the closing question."
  ].join("\n");
}

function buildDeterministicPost({ candidate }) {
  return [
    candidate.scenario + " " + candidate.conventionalFix.charAt(0).toUpperCase() + candidate.conventionalFix.slice(1) + " sounds reasonable, but it does not solve the part that keeps costing the business time. What I eventually realized was this: " + candidate.truth,
    "That is why the " + candidate.concept.displayName + " matters. In plain terms, it means " + candidate.concept.businessTranslation + ". Think of it like " + candidate.concept.analogy + ". " + candidate.evidence + " The practical consequence is " + candidate.consequence + ".",
    candidate.cta + " " + candidate.question
  ].join("\n\n");
}

function validatePost({ post, candidate, doctrine, ledger }) {
  const text = String(post || "").trim();
  const lower = text.toLowerCase();
  const errors = [];
  const warnings = [];
  const conceptNames = [];
  const paragraphCount = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean).length;

  for (const forbidden of doctrine.naming.forbidden) {
    if (lower.includes(forbidden.toLowerCase())) errors.push("forbidden product or platform naming: " + forbidden);
  }
  if (wordCount(text) < doctrine.output.minWords || wordCount(text) > doctrine.output.maxWords) errors.push("word count outside output contract");
  if (/^\s*(#|title:|post:|draft:|caption:|here is|here's)/i.test(text)) errors.push("post begins with a heading or meta label");
  if (/^\s*(?:#{1,6}\s+|\*\*[^*]+\*\*\s*:?)|^\s*(?:platform-agnostic social media post|business moment|canonical architecture concept|workplace analogy|implementation evidence|practical consequence|cta option|closing business question)\s*:/im.test(text)) errors.push("post contains headings or section labels");
  const minParagraphs = Number(doctrine.output.minParagraphs || 2);
  const maxParagraphs = Number(doctrine.output.maxParagraphs || 3);
  if (paragraphCount < minParagraphs || paragraphCount > maxParagraphs) errors.push("post paragraph shape is outside the writing contract");
  if (/#\w+/.test(text)) errors.push("hashtags are not allowed");
  if (/citation:|footnote:|\[[^\]]+\]\([^)]+\)/i.test(text)) errors.push("citations or links are not allowed");
  if ((text.match(/\?/g) || []).length !== 1) errors.push("post must contain exactly one closing business question");
  if (!text.endsWith("?")) errors.push("post must end immediately after the closing business question");
  if ((lower.match(/\bworkflow\b/g) || []).length > 1) errors.push("CTA keyword is repeated");
  if (/\b(?:the cta for this post|the practical consequence of this|implementation evidence of this|in today's digital age|the solution lies in|the key is to recognize)\b/i.test(text)) errors.push("post contains generic or meta explanatory framing");
  if (!lower.includes(candidate.concept.displayName.toLowerCase())) errors.push("selected canonical architecture concept is missing");
  for (const concept of doctrine.concepts || []) if (lower.includes(concept.toLowerCase())) conceptNames.push(concept);
  if (conceptNames.length !== 1 || conceptNames[0].toLowerCase() !== candidate.concept.displayName.toLowerCase()) errors.push("post explains more than one canonical architecture concept");
  for (const forbiddenClaim of doctrine.claimPolicy.forbidden) if (lower.includes(forbiddenClaim.toLowerCase())) errors.push("unsupported claim language: " + forbiddenClaim);
  for (const prior of ledger.posts || []) {
    const priorOpening = prior.openingText || prior.openingScenario;
    if (normalizeForComparison(firstSentence(text)) === normalizeForComparison(priorOpening)) errors.push("opening scenario repeats a prior post");
    if (normalizeForComparison(lastQuestion(text)) === normalizeForComparison(prior.closingQuestion)) errors.push("closing question repeats a prior post");
  }
  if (!/\b(i|we)\b/i.test(text)) warnings.push("firsthand voice signal is weak");
  if (!/\b(can|could|helps|allows|makes|provides|reduces|improves)\b/i.test(text)) warnings.push("business consequence signal is weak");
  return { ok: errors.length === 0, status: errors.length === 0 ? "passed" : "failed", errors, warnings, wordCount: wordCount(text), paragraphCount, conceptNames };
}

function outputHash(text) {
  return crypto.createHash("sha256").update(String(text || ""), "utf8").digest("hex");
}

function stripProviderMeta(text) {
  return String(text || "").replace(/^\s*(?:markdown|text)\s*:\s*/i, "").trim();
}

export function cleanProviderDraft(text) {
  const original = stripProviderMeta(text);
  const lines = original
    .replace(/```(?:markdown|text)?/gi, "")
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (trimmed === "---") return false;
      if (/^\s*\*\*[^*]+\*\*\s*:?[ \t]*$/i.test(trimmed)) return false;
      if (/^\s*(?:platform-agnostic social media post|business moment|canonical architecture concept|workplace analogy|implementation evidence|practical consequence|cta option|closing business question)\s*:?\s*$/i.test(trimmed)) return false;
      if (/^\s*(?:here is|here's)\b/i.test(trimmed)) return false;
      return true;
    });
  let cleaned = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const questionCount = (cleaned.match(/\?/g) || []).length;
  if (questionCount === 1) {
    const questionIndex = cleaned.lastIndexOf("?");
    const trailing = cleaned.slice(questionIndex + 1).trim();
    if (trailing) cleaned = cleaned.slice(0, questionIndex + 1).trim();
  }
  const paragraphLimit = 3;
  const paragraphs = cleaned.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  while (paragraphs.length > paragraphLimit) {
    const last = paragraphs.pop();
    paragraphs[paragraphs.length - 1] = paragraphs[paragraphs.length - 1] + " " + last;
  }
  cleaned = paragraphs.join("\n\n").trim();
  return {
    text: cleaned,
    changed: cleaned !== original,
    removedWrapper: cleaned !== original && (lines.length !== original.split(/\r?\n/).length || questionCount === 1)
  };
}

export async function loadSocialContentState() {
  await ensureSocialDirs();
  return {
    doctrine: await readJson(DOCTRINE_PATH),
    audience: await readJson(AUDIENCE_PATH),
    concepts: await readJson(CONCEPTS_PATH),
    corpus: await readJson(CORPUS_PATH),
    ledger: await readJson(LEDGER_PATH),
    guidance: await readJson(GUIDANCE_PATH),
    learningLog: await readJsonl(LEARNING_LOG_PATH),
    metrics: await fs.readFile(METRICS_PATH, "utf8").then((text) => JSON.parse(text)).catch(() => emptyMetrics())
  };
}

export async function generateNextSocialPost(options = {}) {
  const state = await loadSocialContentState();
  const candidate = selectCandidate(state);
  const prompt = buildGenerationPrompt({ candidate, doctrine: state.doctrine, guidance: state.guidance });
  const provider = normalizeProviderName(options.provider || process.env.SOCIAL_CONTENT_PROVIDER || "factforge_qwen_v3_8k");
  let providerRun = null;
  let providerOutput = "";
  const repairAttempts = [];

  try {
    providerRun = await runTask({
      task_id: "social_content_" + timestamp().replace(/[:.]/g, "-"),
      task_type: "chat",
      preferred_provider: provider,
      fallback_policy: "local_only",
      input: { message: prompt, use_shared_context: false, use_application_layer_grounding: false, social_content: true },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Return exactly one platform-agnostic social post", "No product naming", "One architecture concept"],
      validation: ["non_empty_output", "no_secrets"],
      save_as: "social-content-provider-draft"
    }, {
      provider,
      type: "chat",
      useContext: false,
      applicationLayerGrounding: false,
      maxAttemptsPerProvider: 1,
      fastChatFidelity: false
    });
    if (providerRun?.outputPath) providerOutput = await fs.readFile(providerRun.outputPath, "utf8");
  } catch (error) {
    repairAttempts.push("provider_error:" + compact(error.message, 240));
  }

  const validationDoctrine = { ...state.doctrine, concepts: (state.concepts.concepts || []).map((concept) => concept.displayName) };
  const rawProviderDraft = stripProviderMeta(providerOutput);
  const providerValidationBeforeCleanup = validatePost({ post: rawProviderDraft, candidate, doctrine: validationDoctrine, ledger: state.ledger });
  const cleanup = cleanProviderDraft(rawProviderDraft);
  const providerDraft = cleanup.text;
  const providerValidation = validatePost({ post: providerDraft, candidate, doctrine: validationDoctrine, ledger: state.ledger });
  let post = providerDraft;
  let validation = providerValidation;
  const usedDeterministicFallback = !providerValidation.ok;
  const providerContractFailedBeforeCleanup = !providerValidationBeforeCleanup.ok;
  if (cleanup.changed) repairAttempts.push("deterministic_format_cleanup:" + (providerValidation.ok ? "passed" : "still_failed"));
  if (!providerValidation.ok) {
    repairAttempts.push("provider_validation_failed:" + providerValidation.errors.join(" | "));
    repairAttempts.push("deterministic_fallback");
    post = buildDeterministicPost({ candidate });
    validation = validatePost({ post, candidate, doctrine: validationDoctrine, ledger: state.ledger });
  }
  if (!validation.ok) throw new Error("Social content validation failed after deterministic fallback: " + validation.errors.join("; "));

  if (options.dryRun === true) {
    return {
      ok: true,
      dryRun: true,
      post,
      selectedAudience: candidate.audience,
      narrativeStage: candidate.narrativeStage,
      businessPain: candidate.pain,
      businessTruth: candidate.truth,
      architectureConcept: candidate.concept.displayName,
      providerRequested: provider,
      providerSelected: providerRun?.providerSelected || null,
      providerValidation,
      validation,
      repairAttempts,
      approvalStatus: "approval_required",
      publicationStatus: "draft_not_published",
      publicationLedgerPath: LEDGER_PATH
    };
  }

  const generatedAt = timestamp();
  const postId = "social_post_" + String(candidate.sequence).padStart(3, "0");
  const outputPath = path.join(OUTPUT_ROOT, postId + "-" + slug(candidate.concept.id) + ".md");
  await fs.writeFile(outputPath, post.trim() + "\n", "utf8");
  const receipt = {
    schemaVersion: "microforge.social-content-receipt.v1",
    receiptType: "social_content_generation",
    postId,
    generatedAt,
    providerRequested: provider,
    providerRun: providerRun ? {
      ok: Boolean(providerRun.ok),
      providerSelected: providerRun.providerSelected || null,
      outputPath: providerRun.outputPath || null,
      receiptPath: providerRun.receiptPath || null,
      validationStatus: providerRun.validationStatus || null
    } : null,
    providerDraftPath: providerRun?.outputPath || null,
    providerDraftHash: providerDraft ? outputHash(providerDraft) : null,
    rawProviderDraftHash: rawProviderDraft ? outputHash(rawProviderDraft) : null,
    providerCleanupApplied: cleanup.changed,
    providerValidationBeforeCleanup,
    providerValidation,
    selectedAudience: candidate.audience,
    narrativeStage: candidate.narrativeStage,
    businessPain: candidate.pain,
    businessTruth: candidate.truth,
    architectureConcept: candidate.concept.displayName,
    architectureConceptId: candidate.concept.id,
    openingScenario: candidate.scenario,
    openingText: firstSentence(post),
    narrativeShape: candidate.shape,
    analogy: candidate.concept.analogy,
    cta: candidate.cta,
    dmKeyword: "workflow",
    closingQuestion: candidate.question,
    sourceIds: candidate.sourceIds,
    validation,
    repairAttempts,
    deterministicFallbackUsed: usedDeterministicFallback,
    pairedFailureExamplePath: null,
    approvalStatus: "approval_required",
    publicationStatus: "draft_not_published",
    outputPath,
    outputHash: outputHash(post),
    timestamp: generatedAt
  };
  const receiptPath = path.join(RECEIPT_ROOT, postId + "-" + generatedAt.replace(/[:.]/g, "-") + ".json");
  const examplePath = providerContractFailedBeforeCleanup ? path.join(FAILURE_EXAMPLE_ROOT, postId + ".json") : null;
  receipt.pairedFailureExamplePath = examplePath;
  if (examplePath) {
    const failureGuidance = guidanceForValidationErrors(providerValidationBeforeCleanup.errors);
    await writeJson(examplePath, {
      schemaVersion: "microforge.social-editorial-failure-example.v1",
      exampleId: postId,
      recordedAt: generatedAt,
      provider: providerRun?.providerSelected || provider,
      failedDraftPath: providerRun?.outputPath || null,
      failedDraft: rawProviderDraft,
      cleanedDraft: providerDraft,
      acceptedDraftPath: outputPath,
      acceptedDraft: post,
      providerValidationBeforeCleanup,
      providerValidation,
      acceptedValidation: validation,
      violatedRules: providerValidationBeforeCleanup.errors,
      guidance: failureGuidance,
      receiptPath
    });
    await appendJsonl(LEARNING_LOG_PATH, {
      schemaVersion: "microforge.social-learning-log.v1",
      recordedAt: generatedAt,
      exampleId: postId,
      provider: providerRun?.providerSelected || provider,
      violatedRules: providerValidationBeforeCleanup.errors,
      guidance: failureGuidance
    });
  }
  await writeJson(receiptPath, receipt);

  state.ledger.posts = [...(state.ledger.posts || []), {
    postId,
    generationTimestamp: generatedAt,
    activeAudience: candidate.audience,
    narrativeStage: candidate.narrativeStage,
    businessPain: candidate.pain,
    businessTruth: candidate.truth,
    architectureConcept: candidate.concept.id,
    openingScenario: candidate.scenario,
    analogyUsed: candidate.concept.analogy,
    ctaType: "direct-message invitation",
    ctaText: candidate.cta,
    dmKeyword: "workflow",
    closingQuestion: candidate.question,
    sourceIds: candidate.sourceIds,
    validationResult: validation.status,
    approvalStatus: "approval_required",
    publicationStatus: "draft_not_published",
    outputPath,
    receiptPath
  }];
  state.ledger.nextSequence = candidate.sequence + 1;
  state.ledger.narrativeStage = NARRATIVE_STAGES[(NARRATIVE_STAGES.indexOf(candidate.narrativeStage) + 1) % NARRATIVE_STAGES.length];
  await writeJson(LEDGER_PATH, state.ledger);

  const metrics = { ...emptyMetrics(), ...(state.metrics || {}) };
  metrics.generationAttempts += 1;
  metrics.providerDrafts += providerRun?.outputPath ? 1 : 0;
  metrics.providerDraftPasses += providerRun?.outputPath && providerValidation.ok ? 1 : 0;
  metrics.providerDraftFailures += providerRun?.outputPath && !providerValidation.ok ? 1 : 0;
  metrics.providerFormatFailures += providerRun?.outputPath && !providerValidationBeforeCleanup.ok ? 1 : 0;
  metrics.providerErrors += providerRun?.outputPath ? 0 : 1;
  metrics.deterministicFallbacks += usedDeterministicFallback ? 1 : 0;
  metrics.acceptedDrafts += 1;
  for (const error of providerValidationBeforeCleanup.errors || []) metrics.ruleFailures[error] = Number(metrics.ruleFailures[error] || 0) + 1;
  metrics.lastUpdatedAt = generatedAt;
  await writeJson(METRICS_PATH, metrics);

  return {
    ok: true,
    post,
    postId,
    outputPath,
    receiptPath,
    publicationLedgerPath: LEDGER_PATH,
    selectedAudience: candidate.audience,
    narrativeStage: candidate.narrativeStage,
    businessPain: candidate.pain,
    businessTruth: candidate.truth,
    architectureConcept: candidate.concept.displayName,
    providerRequested: provider,
    providerSelected: providerRun?.providerSelected || null,
    validation,
    repairAttempts,
    approvalStatus: "approval_required",
    publicationStatus: "draft_not_published"
  };
}

export function isSocialEngineCommand(value) {
  return String(value || "").trim().replace(/\s+/g, " ") === SOCIAL_ENGINE_COMMAND;
}

export async function dispatchSocialEngineCommand(value, options = {}) {
  if (!isSocialEngineCommand(value)) return null;
  return generateNextSocialPost(options);
}

export async function socialContentHealth() {
  const state = await loadSocialContentState();
  const errors = [];
  const conceptIds = new Set((state.concepts.concepts || []).map((concept) => concept.id));
  const sourceIds = new Set((state.corpus.sources || []).map((source) => source.id));
  for (const blueprint of CANDIDATE_BLUEPRINTS) if (!conceptIds.has(blueprint.concept)) errors.push("candidate concept missing: " + blueprint.concept);
  for (const concept of state.concepts.concepts || []) for (const sourceId of concept.sourceIds || []) if (!sourceIds.has(sourceId)) errors.push("concept source missing: " + sourceId);
  return {
    ok: errors.length === 0,
    status: errors.length ? "failed" : "passed",
    candidateCount: CANDIDATE_BLUEPRINTS.length,
    conceptCount: state.concepts.concepts?.length || 0,
    sourceCount: state.corpus.sources?.length || 0,
    publicationCount: state.ledger.posts?.length || 0,
    activeAudience: state.ledger.activeAudience || state.audience.activeAudience,
    narrativeStage: state.ledger.narrativeStage || state.audience.narrativeStage,
    errors
  };
}

export const SOCIAL_CONTENT_PATHS = {
  doctrine: DOCTRINE_PATH,
  audience: AUDIENCE_PATH,
  concepts: CONCEPTS_PATH,
  corpus: CORPUS_PATH,
  ledger: LEDGER_PATH,
  guidance: GUIDANCE_PATH,
  learningLog: LEARNING_LOG_PATH,
  metrics: METRICS_PATH,
  failureExampleRoot: FAILURE_EXAMPLE_ROOT,
  outputRoot: OUTPUT_ROOT,
  receiptRoot: RECEIPT_ROOT
};
