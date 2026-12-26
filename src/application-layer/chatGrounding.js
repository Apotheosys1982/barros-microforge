import path from "node:path";
import { createApplicationLayerService } from "./queryService.js";
import { PROJECT_ROOT } from "./registryLoader.js";
import { normalizeTerm } from "../contracts/chatFidelityValidator.js";
import { sanitizeText } from "../providers/types.js";
import { buildUserEducationGrounding, classifyUserEducationIntent } from "./userEducation.js";

const MAX_OBJECTS = 10;

const CORE_APPLICATION_LAYER_OBJECTS = [
  ["project", "microforge", "current project"],
  ["contextSource", "live_repository_files", "authority boundary"],
  ["contextSource", "receipts", "proof trail"],
  ["contextSource", "reports", "verified status"],
  ["policy", "repository_state_outranks_model_memory", "authority rule"],
  ["policy", "inspect_before_claiming_file_knowledge", "grounding rule"]
];

const TOPIC_OBJECTS = [
  {
    match: /\b(application\s+layer|app\s+layer|registry|registries|schema|schemas|policy|policies|relationship|relationships|authority|canonical|truth|drift|sync)\b/i,
    objects: [
      ["mode", "health", "health view"],
      ["action", "run_agent_fixture", "tested flow"],
      ["contextSource", "workspace_doctrine_agents_md", "workspace doctrine"]
    ],
    terms: ["application layer", "registry", "schemas", "policies", "relationships", "authority boundaries", "receipts"]
  },
  {
    match: /\b(worker|workers|model|models|provider|providers|factforge|ornith|gemma|gemma4|apfel|qwen|openrouter|nim|omniroute|9router|ninerouter|ollama|cloud|local|gateway)\b/i,
    objects: [
      ["worker", "factforge_qwen_v3_8k", "default local worker"],
      ["worker", "ornith_microforge_v2", "heavy local worker"],
      ["worker", "gemma4_surface_briefing_v1", "Gemma worker"],
      ["worker", "deepseek_microforge_v1", "DeepSeek reasoning worker"],
      ["worker", "apfel_foundation_worker_v1", "Apple worker"],
      ["provider", "omniroute", "OmniRoute local gateway"],
      ["provider", "ninerouter", "9Router local gateway"],
      ["policy", "local_first_default", "routing policy"],
      ["policy", "cloud_requires_explicit_enablement", "cloud guardrail"],
      ["policy", "heavy_worker_requires_explicit_enablement", "heavy worker guardrail"]
    ],
    terms: ["workers", "providers", "local first", "explicit selection", "gateway cost tier not verifiable"]
  },
  {
    match: /\b(surface\s*spec|surfacespec|compiler|compile|export|validator|validation|contract)\b/i,
    objects: [
      ["mode", "surface_spec", "SurfaceSpec mode"],
      ["action", "generate_surface_spec", "generation action"],
      ["action", "validate_surface_spec", "validation action"],
      ["action", "export_surface_spec", "compiler handoff action"],
      ["policy", "validated_spec_required_before_compile", "compiler guardrail"],
      ["project", "webmnem_surface_compiler", "compiler project"]
    ],
    terms: ["SurfaceSpec", "validation", "compiler handoff", "request fidelity"]
  },
  {
    match: /\b(context|memory|cache|card|cards|receipt|receipts|artifact|artifacts|report|reports)\b/i,
    objects: [
      ["mode", "context_cache", "context cache mode"],
      ["contextSource", "shared_context_cache", "context cards"],
      ["contextSource", "receipts", "receipts"],
      ["contextSource", "reports", "reports"],
      ["policy", "source_provenance_attached_to_derived_artifact", "lineage policy"]
    ],
    terms: ["context cards", "artifact pointers", "receipts", "source of truth"]
  },
  {
    match: /\b(chat|learning\s+lab|snippet|snippet\s+forge|terminal|pty|bridge|launcher|health|site|desktop|gui)\b/i,
    objects: [
      ["mode", "chat", "chat mode"],
      ["mode", "learning_lab", "Learning Lab mode"],
      ["mode", "snippet_forge", "Snippet Forge mode"],
      ["mode", "terminal", "terminal mode"],
      ["mode", "health", "health mode"],
      ["action", "open_terminal", "terminal action"]
    ],
    terms: ["modes", "bridge", "desktop GUI", "terminal", "health"]
  }
];

function compact(value, maxChars = 900) {
  const text = sanitizeText(String(value ?? "")).replace(/\s+/g, " ").trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}...` : text;
}

function normalizeChatQuestion(task) {
  const input = task.input || {};
  const priorMessages = Array.isArray(input.messages)
    ? input.messages.map((message) => message?.content || "").join(" ")
    : "";
  return [input.message, input.instruction, input.context, priorMessages]
    .filter(Boolean)
    .join(" ");
}

export function chatNeedsApplicationLayerGrounding(task) {
  if (task.task_type !== "chat") return false;
  if (task.input?.use_application_layer_grounding === false) return false;
  const text = normalizeChatQuestion(task);
  if (!text.trim()) return false;

  if (classifyUserEducationIntent(text)) return true;

  const asksAboutMicroForge =
    /\b(microforge|local\s+micro\s+worker|micro\s*worker|router|this\s+app|the\s+app|our\s+app|this\s+system|the\s+system|operator\s+console)\b/i.test(text);
  const asksOperational =
    /\b(application\s+layer|app\s+layer|registry|worker|workers|provider|providers|model|models|mode|modes|surface\s*spec|surfacespec|context\s+cache|receipt|receipts|artifact|artifacts|validator|validation|compiler|health|drift|sync|policy|policies|terminal|bridge|launcher|site|desktop|gui|factforge|ornith|gemma|apfel|qwen|openrouter|nim|omniroute|9router|ninerouter|gateway|ollama)\b/i.test(text);
  const asksHowOrWhat = /\b(what|how|why|where|which|explain|describe|status|available|work|works|doing|using|used)\b/i.test(text);

  return Boolean((asksAboutMicroForge && (asksOperational || asksHowOrWhat)) || /\b(application\s+layer|app\s+layer)\b/i.test(text));
}

function makeTerm(term, kind = "application-layer", aliases = []) {
  const normalized = normalizeTerm(term);
  if (!normalized) return null;
  const allAliases = [...new Set([normalized, ...aliases.map(normalizeTerm).filter(Boolean)])];
  return {
    term,
    normalized,
    aliases: allAliases,
    source_card_id: null,
    source_mode: "application-layer",
    kind,
    required: true
  };
}

function uniqueTerms(terms) {
  const seen = new Set();
  const result = [];
  for (const term of terms.map((value) => typeof value === "string" ? makeTerm(value) : value).filter(Boolean)) {
    if (!term.normalized || seen.has(term.normalized)) continue;
    seen.add(term.normalized);
    result.push(term);
  }
  return result;
}

function addObject(selections, type, id, reason) {
  const key = `${type}:${id}`;
  if (selections.has(key)) return;
  selections.set(key, { type, id, reason });
}

function selectObjectReferences(question) {
  const selections = new Map();
  const terms = ["MicroForge", "application layer", "registry", "receipts"];
  for (const [type, id, reason] of CORE_APPLICATION_LAYER_OBJECTS) addObject(selections, type, id, reason);
  for (const topic of TOPIC_OBJECTS) {
    if (!topic.match.test(question)) continue;
    for (const [type, id, reason] of topic.objects) addObject(selections, type, id, reason);
    terms.push(...topic.terms);
  }
  return {
    objectRefs: [...selections.values()].slice(0, MAX_OBJECTS),
    terms: uniqueTerms(terms).slice(0, 12)
  };
}

function educationTermsForIntent(intent) {
  const terms = {
    current_runtime: ["MicroForge", "model", "provider", "routing gateway"],
    orientation: ["MicroForge", "local AI", "application layer", "receipts"],
    architecture: ["application layer", "routing layer", "worker", "validator", "receipts"],
    privacy_and_cost: ["local", "cloud", "privacy", "cost", "explicit selection"],
    comparison: ["application layer", "routing", "validation", "context cache", "vector database"],
    trust_and_limits: ["authority", "validation", "artifact", "receipt", "source of truth"],
    operational_concept: ["MicroForge", "worker", "provider", "artifact", "receipt"]
  };
  return terms[intent] || [];
}

function registryTypeLabel(type) {
  return type.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/-/g, " ");
}

function formatPathBinding(binding) {
  const rawPath = typeof binding === "string" ? binding : binding?.path;
  if (!rawPath) return null;
  const absolute = path.isAbsolute(rawPath) ? rawPath : path.join(PROJECT_ROOT, rawPath);
  const displayPath = absolute.startsWith(PROJECT_ROOT)
    ? path.relative(PROJECT_ROOT, absolute)
    : absolute;
  return [displayPath, typeof binding === "object" ? binding.source : null].filter(Boolean).join(" - ");
}

function summarizeObject(service, ref) {
  const object = service.getObjectById(ref.type, ref.id);
  if (!object) {
    return {
      ...ref,
      found: false,
      line: `- missing ${ref.type}:${ref.id} (${ref.reason})`
    };
  }

  const sourcePaths = (object.authoritativePaths || [])
    .map(formatPathBinding)
    .filter(Boolean)
    .slice(0, 3);
  const metadata = object.metadata || {};
  const metadataBits = [
    metadata.microforgeProvider ? `provider=${metadata.microforgeProvider}` : null,
    metadata.ollamaModel ? `ollama=${metadata.ollamaModel}` : null,
    metadata.model ? `model=${metadata.model}` : null,
    metadata.contextWindowTarget ? `ctx=${metadata.contextWindowTarget}` : null,
    metadata.defaultUseContext !== undefined ? `defaultContext=${metadata.defaultUseContext}` : null,
    metadata.explicitSelectionRequired ? "explicitSelection=true" : null,
    metadata.cloud ? "cloud=true" : null,
    metadata.heavyWorker ? "heavy=true" : null
  ].filter(Boolean);

  return {
    type: ref.type,
    id: ref.id,
    reason: ref.reason,
    found: true,
    displayName: object.displayName || object.id,
      description: compact(object.description, 160),
    status: object.status || "unknown",
    sourceOfTruth: object.sourceOfTruth || null,
    authoritativePaths: sourcePaths,
    tags: object.tags || [],
    metadata: metadataBits,
    line: [
      `- ${registryTypeLabel(ref.type)}:${object.id} (${object.status || "unknown"})`,
      `  name=${object.displayName || object.id}`,
      `  description=${compact(object.description, 160)}`,
      metadataBits.length ? `  metadata=${metadataBits.join(", ")}` : null,
      ref.reason ? `  whySelected=${ref.reason}` : null
    ].filter(Boolean).join("\n")
  };
}

function summarizeRelationships(service, refs) {
  const selectedKeys = new Set(refs.map((ref) => `${ref.type}:${ref.id}`));
  return service.registry.relationships
    .filter((relationship) => selectedKeys.has(`${relationship.fromType}:${relationship.fromId}`) || selectedKeys.has(`${relationship.toType}:${relationship.toId}`))
    .slice(0, 6)
    .map((relationship) => [
      `${relationship.fromType}:${relationship.fromId}`,
      `--${relationship.type}-->`,
      `${relationship.toType}:${relationship.toId}`,
      relationship.evidence ? `(${compact(relationship.evidence, 180)})` : null
    ].filter(Boolean).join(" "));
}

function buildDigest({ service, question, objects, relationships, terms, education }) {
  return [
    "Canonical MicroForge application-layer grounding:",
    "Use this packet as authoritative MicroForge context before general model knowledge.",
    "Do not answer as if the user asked for a generic software architecture definition.",
    education?.digest || null,
    "",
    "Definition:",
    "In MicroForge, the application layer is the versioned operational registry, schema, policy, relationship, and authority layer under application-layer/. It defines what the app knows it can operate: projects, workers, providers, model profiles, modes, context sources, SurfaceSpec types, compilers, tools, actions, policies, artifact types, validators, receipt types, harnesses, escalation routes, resource profiles, and relationships.",
    "",
    "Boundary:",
    "The router prompt tells the selected model how to answer. The application-layer registry defines operational objects and source-of-truth bindings. Receipts and artifacts remain the proof trail. Shared Context Cache is continuity, not authority.",
    "",
    "How it works:",
    "MicroForge loads application-layer/registry/*.json, validates it against schemas, builds object and relationship indexes, exposes health/drift/sync views through CLI and bridge endpoints, and uses those facts to constrain explanations, worker/mode availability, policies, and tested flows.",
    "",
    `Registry validation status: ${service.registry.validation?.status || "unknown"}`,
    "Authority source: application-layer/registry/*.json plus repository files, reports, receipts, and artifacts.",
    "",
    "Relevant registry objects:",
    ...objects.map((object) => object.line),
    relationships.length ? "" : null,
    relationships.length ? "Relevant relationships:" : null,
    ...relationships.map((relationship) => `- ${relationship}`),
    "",
    `Must preserve terms: ${terms.map((term) => term.term).join(", ")}`,
    "",
    "Answering rules:",
    "- Explain from the registry packet, not generic architecture filler.",
    "- Distinguish the application layer from the old routing layer: routing chooses providers; the application layer defines canonical operational objects, authority, policies, relationships, and proof boundaries.",
    "- If asked what is currently wired, say what this packet proves and do not overclaim full Chat integration beyond the current run.",
    `Matched user question: ${compact(question, 500)}`
  ].filter((line) => line !== null).join("\n");
}

const APPLICATION_LAYER_CHAT_CACHE_TTL_MS = 30_000;
let applicationLayerServiceCache = null;
let applicationLayerServiceCacheExpiresAt = 0;
let applicationLayerServiceCachePromise = null;

async function getApplicationLayerService() {
  const now = Date.now();
  if (applicationLayerServiceCache && applicationLayerServiceCacheExpiresAt > now) {
    return applicationLayerServiceCache;
  }
  if (!applicationLayerServiceCachePromise) {
    applicationLayerServiceCachePromise = createApplicationLayerService({ failClosed: false });
  }
  try {
    applicationLayerServiceCache = await applicationLayerServiceCachePromise;
    applicationLayerServiceCacheExpiresAt = Date.now() + APPLICATION_LAYER_CHAT_CACHE_TTL_MS;
    return applicationLayerServiceCache;
  } finally {
    applicationLayerServiceCachePromise = null;
  }
}

export async function prepareApplicationLayerChatGrounding(task, options = {}) {
  if (options.applicationLayerGrounding === false || !chatNeedsApplicationLayerGrounding(task)) {
    task.application_layer_grounding = {
      used: false,
      skipReason: options.applicationLayerGrounding === false ? "disabled" : "not_operational_question"
    };
    return task;
  }

  const question = normalizeChatQuestion(task);
  try {
    const service = await getApplicationLayerService();
    const { objectRefs, terms } = selectObjectReferences(question);
    const objects = objectRefs.map((ref) => summarizeObject(service, ref));
    const relationships = summarizeRelationships(service, objectRefs);
    const education = await buildUserEducationGrounding({
      question,
      task,
      providerStatuses: options.providerStatuses || {}
    });
    const allTerms = uniqueTerms([...terms, ...educationTermsForIntent(education?.intent)]);
    task.application_layer_grounding = {
      used: true,
      intent: "microforge_operational_question",
      source: "application-layer-registry",
      registryStatus: service.registry.validation?.status || "unknown",
      objectCount: objects.filter((object) => object.found).length,
      objects,
      relationships,
      mustMentionTerms: allTerms,
      education,
      digest: buildDigest({ service, question, objects, relationships, terms: allTerms, education })
    };
  } catch (error) {
    task.application_layer_grounding = {
      used: false,
      skipReason: "application_layer_load_failed",
      error: sanitizeText(error.message),
      digest: [
        "Application-layer grounding was requested but the registry could not be loaded.",
        "Do not answer from generic model memory. Say that MicroForge could not load the application-layer registry and that the registry must be inspected before making authoritative claims.",
        `Error: ${sanitizeText(error.message)}`
      ].join("\n")
    };
  }
  return task;
}

export function appendApplicationLayerGroundingToMessages(messages, grounding) {
  if (!grounding?.digest) return messages;
  return [
    messages[0],
    {
      role: "system",
      content: grounding.digest
    },
    ...messages.slice(1)
  ];
}

export function groundingTermsForTask(task) {
  return Array.isArray(task.application_layer_grounding?.mustMentionTerms)
    ? task.application_layer_grounding.mustMentionTerms
    : [];
}

export function applicationLayerGroundingForResult(grounding) {
  if (!grounding) return null;
  return {
    used: Boolean(grounding.used),
    skipReason: grounding.skipReason || null,
    error: grounding.error || null,
    intent: grounding.intent || null,
    source: grounding.source || null,
    registryStatus: grounding.registryStatus || null,
    objectCount: grounding.objectCount || 0,
    objects: (grounding.objects || []).map((object) => ({
      type: object.type,
      id: object.id,
      displayName: object.displayName || object.id,
      status: object.status || null,
      reason: object.reason || null,
      found: Boolean(object.found)
    })),
    relationships: grounding.relationships || [],
    mustMentionTerms: (grounding.mustMentionTerms || []).map((term) => term.term || term),
    education: grounding.education ? {
      guideVersion: grounding.education.guideVersion || null,
      intent: grounding.education.intent || null,
      selectedProvider: grounding.education.selectedProvider || null,
      selectedProviderLabel: grounding.education.selectedProviderLabel || null,
      selectedModel: grounding.education.selectedModel || null,
      availability: grounding.education.availability || null
    } : null
  };
}
