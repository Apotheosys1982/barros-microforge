export const SURFACE_SPEC_VERSION = "0.1";

export const SURFACE_SPEC_REQUIRED_KEYS = [
  "spec_version",
  "surface_id",
  "surface_type",
  "title",
  "purpose",
  "audience",
  "business_context",
  "primary_outcome",
  "inputs",
  "fields",
  "sections",
  "actions",
  "validation_rules",
  "outputs",
  "receipt",
  "security_boundaries",
  "compiler_targets",
  "metadata"
];

export const SURFACE_TYPES = [
  "landing_page",
  "lead_capture",
  "intake_form",
  "dashboard",
  "calculator",
  "receipt_page",
  "marketplace_listing",
  "pdf_guide_helper",
  "workflow_tool",
  "static_site",
  "other"
];

export const FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "textarea",
  "select",
  "checkbox",
  "radio",
  "date",
  "number",
  "url",
  "hidden"
];

export const SECTION_TYPES = [
  "hero",
  "problem",
  "solution",
  "proof",
  "features",
  "form",
  "faq",
  "cta",
  "receipt",
  "footer",
  "custom"
];

export const ACTION_TYPES = [
  "submit_form",
  "copy_output",
  "download_file",
  "open_modal",
  "navigate",
  "generate_receipt"
];

export const PROVIDER_NAMES = ["apfel", "factforge_qwen_v3_8k", "gemma4_surface", "qwen_small", "ornith", "openrouter", "nvidia_nim", "omniroute", "ninerouter", "mock"];

export const SURFACE_SPEC_PROMPT_TEMPLATE = [
  "You are filling a strict SurfaceSpec v0.1 JSON contract.",
  "Return valid JSON only.",
  "Do not explain.",
  "Do not use Markdown.",
  "Do not change the schema.",
  "Do not omit required keys.",
  "Create a complete surface specification from the user's natural-language request.",
  "If information is missing, put it in inputs.missing_info and make reasonable assumptions in inputs.assumptions.",
  "The output must validate against SurfaceSpec v0.1."
].join(" ");

export function makeSurfaceSpecPrompt(naturalLanguageRequest) {
  return [
    SURFACE_SPEC_PROMPT_TEMPLATE,
    "",
    `Natural-language request: ${naturalLanguageRequest}`,
    "",
    `Required top-level keys: ${SURFACE_SPEC_REQUIRED_KEYS.join(", ")}`,
    "",
    "Return a single JSON object only."
  ].join("\n");
}

export function makeSurfaceSpecTask({
  instruction,
  provider = "apfel",
  fallbackPolicy = "local_only",
  taskId = null,
  saveAs = "surface-spec"
}) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return {
    task_id: taskId || `surface_spec_${stamp}`,
    task_type: "surface-spec",
    preferred_provider: provider,
    fallback_policy: fallbackPolicy,
    input: {
      natural_language_request: instruction
    },
    output_contract: {
      format: "json",
      schema: "schemas/surface-spec.v0.1.schema.json",
      spec_version: SURFACE_SPEC_VERSION,
      required_keys: SURFACE_SPEC_REQUIRED_KEYS
    },
    constraints: [
      "Return strict JSON only",
      "Do not use markdown",
      "Do not change the SurfaceSpec schema",
      "If details are missing, put them in inputs.missing_info",
      "Use inputs.assumptions for reasonable assumptions"
    ],
    validation: ["surface_spec_v0_1"],
    save_as: saveAs
  };
}
