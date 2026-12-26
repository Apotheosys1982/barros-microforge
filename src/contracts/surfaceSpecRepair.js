import {
  ACTION_TYPES,
  FIELD_TYPES,
  PROVIDER_NAMES,
  SECTION_TYPES,
  SURFACE_SPEC_VERSION,
  SURFACE_TYPES
} from "./surfaceSpecContract.js";
import { extractRequestedFieldsFromInstruction } from "./surfaceSpecValidator.js";

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null || value === "") return [];
  return [String(value)];
}

function compactString(value, fallback = "") {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function kebab(value, fallback = "surface") {
  const text = compactString(value, fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return text.length >= 2 ? text : fallback;
}

function snake(value, fallback = "field") {
  const text = compactString(value, fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 120);
  return text || fallback;
}

function titleCase(value) {
  return compactString(value, "Field")
    .replace(/[-_]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function validKebab(value) {
  return /^[a-z0-9][a-z0-9-]{1,120}$/.test(String(value || ""));
}

function validSnake(value) {
  return /^[a-z][a-z0-9_]{0,120}$/.test(String(value || ""));
}

function addRepair(repairs, name, changed) {
  if (changed) repairs.push(name);
}

function pickTitle(spec, request) {
  const current = compactString(spec.title);
  if (current && current !== "...") return current;
  if (/dispatcher|towing/i.test(request)) return "Towing Dispatcher Applicant Workflow";
  if (/real estate|seller/i.test(request)) return "Real Estate Seller Lead Capture";
  if (/marketplace|listing/i.test(request)) return "Marketplace Listing Surface";
  if (/dashboard/i.test(request)) return "Dashboard Surface";
  return "Generated Surface";
}

function inferSurfaceType(request, current) {
  if (SURFACE_TYPES.includes(current) && current !== "other") return current;
  const text = request.toLowerCase();
  if (/dashboard|metrics|reporting/.test(text)) return "dashboard";
  if (/calculator|estimate|quote/.test(text)) return "calculator";
  if (/pdf|guide|document helper/.test(text)) return "pdf_guide_helper";
  if (/marketplace|listing|catalog/.test(text)) return "marketplace_listing";
  if (/receipt/.test(text) && !/lead|capture|form|applicant|candidate/.test(text)) return "receipt_page";
  if (/workflow|tool/.test(text)) return "workflow_tool";
  if (/intake/.test(text)) return "intake_form";
  if (/landing|homepage|site/.test(text)) return "landing_page";
  if (/lead|capture|form|applicant|candidate|contact/.test(text)) return "lead_capture";
  return "lead_capture";
}

function inferIndustry(request, current) {
  if (compactString(current)) return compactString(current);
  const text = request.toLowerCase();
  if (/tow|dispatcher/.test(text)) return "towing";
  if (/real estate|seller|home/.test(text)) return "real estate";
  if (/legal|law|attorney/.test(text)) return "legal services";
  if (/restaurant|food/.test(text)) return "hospitality";
  return "local service";
}

function uniqueStrings(values) {
  return [...new Set(values.map((value) => compactString(value)).filter(Boolean))];
}

function looseNormalize(value) {
  return compactString(value)
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function objectWithDefaults(value, defaults, repairs, repairName) {
  const target = isObject(value) ? { ...value } : {};
  let changed = !isObject(value);
  for (const [key, fallback] of Object.entries(defaults)) {
    if (Array.isArray(fallback)) {
      if (!Array.isArray(target[key])) {
        target[key] = fallback;
        changed = true;
      }
    } else if (typeof fallback === "boolean") {
      if (typeof target[key] !== "boolean") {
        target[key] = fallback;
        changed = true;
      }
    } else if (!compactString(target[key])) {
      target[key] = fallback;
      changed = true;
    }
  }
  addRepair(repairs, repairName, changed);
  return target;
}

function fieldType(label) {
  const text = label.toLowerCase();
  if (/email/.test(text)) return "email";
  if (/phone|mobile|telephone|cell/.test(text)) return "phone";
  if (/note|message|comment|description|details|experience/.test(text)) return "textarea";
  if (/speed|amount|quantity|count|number|price|budget|zip/.test(text)) return "number";
  if (/date/.test(text)) return "date";
  if (/url|website|link/.test(text)) return "url";
  if (/agree|consent|confirm/.test(text)) return "checkbox";
  return "text";
}

function validationFor(type, label, required) {
  const rules = [];
  if (required) rules.push("required");
  if (type === "email") rules.push("email");
  if (type === "phone") rules.push("phone");
  if (type === "url") rules.push("url");
  if (type === "number") rules.push("number");
  return {
    rules,
    error_message: required ? `${label} is required.` : `Enter a valid ${label.toLowerCase()}.`
  };
}

function fieldSeedCandidates(spec, request) {
  const text = [
    request,
    ...asArray(spec.inputs?.missing_info),
    ...asArray(spec.receipt?.include_fields)
  ].join(" ").toLowerCase();
  const seeds = [];
  const add = (id, label, type = null, required = true) => {
    if (!seeds.some((seed) => seed.id === id)) seeds.push({ id, label, type, required });
  };

  if (/candidate|applicant|name|full name/.test(text)) add("candidate-name", "Candidate Name", "text", true);
  if (/phone|mobile|telephone|cell/.test(text)) add("phone", "Phone", "phone", true);
  if (/email/.test(text)) add("email", "Email", "email", true);
  if (/availability|available|schedule/.test(text)) add("availability", "Availability", "text", true);
  if (/dispatch experience|dispatcher experience|experience/.test(text)) add("dispatch-experience", "Dispatch Experience", "textarea", false);
  if (/typing speed|words per minute|wpm/.test(text)) add("typing-speed", "Typing Speed", "number", false);
  if (/notes|comments|message/.test(text)) add("notes", "Notes", "textarea", false);
  if (/company|business/.test(text) && !/candidate|applicant/.test(text)) add("company-name", "Company Name", "text", true);
  if (/address|location/.test(text)) add("location", "Location", "text", false);
  for (const requestedField of extractRequestedFieldsFromInstruction(request)) {
    add(kebab(requestedField.normalized), titleCase(requestedField.label), fieldType(requestedField.label), true);
  }

  if (seeds.length === 0) {
    add("contact-email", "Email", "email", true);
  }
  return seeds;
}

function fieldMatchesSeed(field, seed) {
  const parts = [
    field.name,
    field.label,
    field.storage_key,
    field.field_id
  ].map(looseNormalize).filter(Boolean);
  const seedParts = [
    seed.id,
    seed.label
  ].map(looseNormalize).filter(Boolean);
  return seedParts.some((seedPart) => {
    const tokens = seedPart.split(" ").filter(Boolean);
    return parts.some((part) => (
      part === seedPart ||
      part.includes(seedPart) ||
      seedPart.includes(part) ||
      tokens.every((token) => part.split(" ").includes(token))
    ));
  });
}

function normalizeField(field, seed = null) {
  const source = isObject(field) ? field : {};
  const label = compactString(source.label, seed?.label || titleCase(source.name || source.field_id || "Field"));
  const id = validKebab(source.field_id) && source.field_id !== "kebab-case-id"
    ? source.field_id
    : kebab(seed?.id || label, "field");
  const type = FIELD_TYPES.includes(source.type) ? source.type : (seed?.type || fieldType(label));
  const required = typeof source.required === "boolean" ? source.required : seed?.required !== false;
  return {
    field_id: id,
    name: compactString(source.name, snake(label)),
    label,
    type,
    required,
    placeholder: compactString(source.placeholder, placeholderFor(type, label)),
    options: asArray(source.options),
    validation: isObject(source.validation)
      ? {
          rules: asArray(source.validation.rules).length ? asArray(source.validation.rules) : validationFor(type, label, required).rules,
          error_message: compactString(source.validation.error_message, validationFor(type, label, required).error_message)
        }
      : validationFor(type, label, required),
    storage_key: validSnake(source.storage_key) ? source.storage_key : snake(label)
  };
}

function placeholderFor(type, label) {
  if (type === "email") return "you@example.com";
  if (type === "phone") return "(555) 555-5555";
  if (type === "number") return "0";
  if (type === "textarea") return `Enter ${label.toLowerCase()}.`;
  return label;
}

function normalizeFields(spec, request, repairs) {
  const fields = Array.isArray(spec.fields) ? spec.fields : [];
  const seeds = fieldSeedCandidates(spec, request);
  if (fields.length > 0) {
    const normalized = fields.map((field) => normalizeField(field));
    const missingSeeds = seeds.filter((seed) => !normalized.some((field) => fieldMatchesSeed(field, seed)));
    const withMissing = [
      ...normalized,
      ...missingSeeds.map((seed) => normalizeField(null, seed))
    ];
    addRepair(repairs, "normalized_fields", JSON.stringify(normalized) !== JSON.stringify(fields));
    addRepair(repairs, "added_missing_requested_fields", missingSeeds.length > 0);
    return withMissing;
  }
  const inferred = seeds.map((seed) => normalizeField(null, seed));
  addRepair(repairs, "inferred_fields", true);
  return inferred;
}

function normalizeSections(spec, fields, repairs) {
  const sections = Array.isArray(spec.sections) ? spec.sections : [];
  const normalize = (section, index) => {
    const source = isObject(section) ? section : {};
    const type = SECTION_TYPES.includes(source.section_type) ? source.section_type : (index === 0 ? "hero" : "custom");
    const id = validKebab(source.section_id) && source.section_id !== "kebab-case-id"
      ? source.section_id
      : kebab(source.heading || type, `${type}-section`);
    return {
      section_id: id,
      section_type: type,
      heading: compactString(source.heading, type === "hero" ? spec.title : titleCase(type)),
      subheading: compactString(source.subheading, type === "hero" ? spec.purpose : ""),
      body: compactString(source.body, ""),
      blocks: Array.isArray(source.blocks) ? source.blocks : []
    };
  };
  if (sections.length > 0) {
    const normalized = sections.map(normalize);
    addRepair(repairs, "normalized_sections", JSON.stringify(normalized) !== JSON.stringify(sections));
    return normalized;
  }
  addRepair(repairs, "inferred_sections", true);
  return [
    {
      section_id: "hero",
      section_type: "hero",
      heading: spec.title,
      subheading: spec.purpose,
      body: "Introduce the workflow and set expectations for review.",
      blocks: []
    },
    {
      section_id: "intake-form",
      section_type: "form",
      heading: "Applicant Details",
      subheading: "Collect the information needed for human review.",
      body: "",
      blocks: fields.map((field) => ({ type: "field", field_id: field.field_id }))
    },
    {
      section_id: "receipt",
      section_type: "receipt",
      heading: "Review Receipt",
      subheading: "Confirm submission details and status.",
      body: "",
      blocks: []
    }
  ];
}

function normalizeActions(spec, repairs) {
  const actions = Array.isArray(spec.actions) ? spec.actions : [];
  const normalize = (action) => {
    const source = isObject(action) ? action : {};
    const type = ACTION_TYPES.includes(source.action_type) ? source.action_type : "submit_form";
    const label = compactString(source.label, type === "submit_form" ? "Submit" : titleCase(type));
    return {
      action_id: validKebab(source.action_id) && source.action_id !== "kebab-case-id" ? source.action_id : kebab(label, "submit"),
      label,
      action_type: type,
      target: compactString(source.target, "intake-form"),
      success_message: compactString(source.success_message, "Receipt created for human review.")
    };
  };
  if (actions.length > 0) {
    const normalized = actions.map(normalize);
    addRepair(repairs, "normalized_actions", JSON.stringify(normalized) !== JSON.stringify(actions));
    return normalized;
  }
  addRepair(repairs, "inferred_actions", true);
  return [
    {
      action_id: "submit-for-review",
      label: "Submit",
      action_type: "submit_form",
      target: "intake-form",
      success_message: "Receipt created for human review."
    }
  ];
}

function normalizeValidationRules(spec, fields, repairs) {
  const rules = Array.isArray(spec.validation_rules) ? spec.validation_rules : [];
  const normalize = (rule) => {
    const source = isObject(rule) ? rule : {};
    const appliesTo = compactString(source.applies_to, fields[0]?.field_id || "surface");
    return {
      rule_id: validKebab(source.rule_id) && source.rule_id !== "kebab-case-id"
        ? source.rule_id
        : kebab(`${appliesTo}-required`, "surface-required"),
      applies_to: appliesTo,
      rule: compactString(source.rule, "field is required"),
      blocking: typeof source.blocking === "boolean" ? source.blocking : true,
      message: compactString(source.message, "Complete the required field.")
    };
  };
  if (rules.length > 0) {
    const normalized = rules.map(normalize);
    addRepair(repairs, "normalized_validation_rules", JSON.stringify(normalized) !== JSON.stringify(rules));
    return normalized;
  }
  addRepair(repairs, "inferred_validation_rules", true);
  const requiredFields = fields.filter((field) => field.required);
  return (requiredFields.length ? requiredFields : fields.slice(0, 1)).map((field) => ({
    rule_id: kebab(`${field.field_id}-required`),
    applies_to: field.field_id,
    rule: field.type === "email" ? "email must be valid" : field.type === "phone" ? "phone must be valid" : "field is required",
    blocking: true,
    message: `${field.label} is required.`
  }));
}

function normalizeProviderName(provider, fallback) {
  if (PROVIDER_NAMES.includes(provider)) return provider;
  if (PROVIDER_NAMES.includes(fallback)) return fallback;
  return "mock";
}

function repairSurfaceSpecObject(original, context) {
  const repairs = [];
  const spec = clone(original);
  const request = compactString(
    context.task?.input?.natural_language_request || spec.inputs?.natural_language_request,
    "Create a strict SurfaceSpec."
  );
  const provider = normalizeProviderName(context.provider, spec.metadata?.created_by_provider);
  const title = pickTitle(spec, request);
  const surfaceType = inferSurfaceType(request, spec.surface_type);
  const industry = inferIndustry(request, spec.business_context?.industry);

  addRepair(repairs, "set_spec_version", spec.spec_version !== SURFACE_SPEC_VERSION);
  spec.spec_version = SURFACE_SPEC_VERSION;

  const nextSurfaceId = validKebab(spec.surface_id) && spec.surface_id !== "kebab-case-id"
    ? spec.surface_id
    : kebab(title, "surface-spec");
  addRepair(repairs, "set_surface_id", spec.surface_id !== nextSurfaceId);
  spec.surface_id = nextSurfaceId;

  addRepair(repairs, "set_surface_type", spec.surface_type !== surfaceType);
  spec.surface_type = surfaceType;

  addRepair(repairs, "set_title", spec.title !== title);
  spec.title = title;

  const purpose = compactString(spec.purpose, `Collect information for ${title.toLowerCase()} and produce a reviewable receipt.`);
  addRepair(repairs, "set_purpose", spec.purpose !== purpose);
  spec.purpose = purpose;

  spec.audience = objectWithDefaults(spec.audience, {
    primary_user: /candidate|applicant/i.test(request) ? "Applicant" : "Visitor",
    buyer_or_operator: /dispatcher|operator/i.test(request) ? "Dispatcher or hiring operator" : "Business operator",
    context: compactString(spec.audience?.context, "Local service workflow")
  }, repairs, "filled_audience");

  spec.business_context = objectWithDefaults(spec.business_context, {
    industry,
    use_case: compactString(spec.business_context?.use_case, title.toLowerCase()),
    offer: compactString(spec.business_context?.offer, "Reviewable intake workflow"),
    trust_problem: compactString(spec.business_context?.trust_problem, "Submitted information needs human review before action.")
  }, repairs, "filled_business_context");

  spec.primary_outcome = objectWithDefaults(spec.primary_outcome, {
    user_action: compactString(spec.primary_outcome?.user_action, "Submit form"),
    business_result: compactString(spec.primary_outcome?.business_result, "A validated SurfaceSpec is ready for review."),
    success_state: compactString(spec.primary_outcome?.success_state, "Receipt generated for human review.")
  }, repairs, "filled_primary_outcome");

  spec.inputs = objectWithDefaults(spec.inputs, {
    natural_language_request: request,
    source_notes: [],
    assumptions: ["Missing implementation details are captured for later review."],
    missing_info: ["Exact routing destination and final copy may need review."]
  }, repairs, "filled_inputs");

  spec.fields = normalizeFields(spec, request, repairs);
  spec.sections = normalizeSections(spec, spec.fields, repairs);
  spec.actions = normalizeActions(spec, repairs);
  spec.validation_rules = normalizeValidationRules(spec, spec.fields, repairs);

  const storageKeys = spec.fields.map((field) => field.storage_key);
  spec.outputs = objectWithDefaults(spec.outputs, {
    display: ["submission confirmation", "human review receipt"],
    files: [],
    storage: storageKeys,
    notifications: []
  }, repairs, "filled_outputs");

  spec.receipt = objectWithDefaults(spec.receipt, {
    enabled: true,
    receipt_title: `${title} Receipt`,
    include_fields: storageKeys,
    include_timestamp: true,
    include_status: true,
    status_values: ["submitted", "review_required", "accepted", "rejected"]
  }, repairs, "filled_receipt");
  if (!spec.receipt.include_fields.length) {
    spec.receipt.include_fields = storageKeys;
    addRepair(repairs, "filled_receipt_fields", true);
  }
  if (spec.receipt.include_fields.some((field) => !validSnake(field))) {
    spec.receipt.include_fields = storageKeys;
    addRepair(repairs, "normalized_receipt_fields", true);
  }

  spec.security_boundaries = objectWithDefaults(spec.security_boundaries, {
    no_credentials: true,
    no_sensitive_data_required: true,
    human_review_required: true,
    notes: ["Do not request credentials or sensitive personal data."]
  }, repairs, "filled_security_boundaries");

  spec.compiler_targets = objectWithDefaults(spec.compiler_targets, {
    php: true,
    static_preview: true,
    cloudflare_later: false,
    netlify_static_later: true
  }, repairs, "filled_compiler_targets");

  const existingTags = asArray(spec.metadata?.tags);
  const existingKeywords = asArray(spec.metadata?.keywords);
  spec.metadata = objectWithDefaults(spec.metadata, {
    tags: uniqueStrings([...existingTags, surfaceType, industry, "surface-spec"]),
    keywords: uniqueStrings([...existingKeywords, title.toLowerCase(), industry]),
    created_by_provider: provider,
    needs_big_model_review: true
  }, repairs, "filled_metadata");
  if (!PROVIDER_NAMES.includes(spec.metadata.created_by_provider)) {
    spec.metadata.created_by_provider = provider;
    addRepair(repairs, "set_metadata_provider", true);
  }
  if (repairs.length > 0) {
    spec.metadata.needs_big_model_review = true;
    spec.metadata.repaired_by_router = true;
    spec.metadata.repair_notes = uniqueStrings(repairs);
  }

  return { spec, repairs: uniqueStrings(repairs) };
}

export function repairSurfaceSpecDraft(output, context = {}) {
  let parsed;
  try {
    parsed = JSON.parse(String(output || ""));
  } catch (error) {
    return {
      repaired: false,
      output,
      repairs: [],
      error: error.message
    };
  }
  if (!isObject(parsed)) {
    return {
      repaired: false,
      output,
      repairs: [],
      error: "SurfaceSpec draft root was not an object."
    };
  }

  const { spec, repairs } = repairSurfaceSpecObject(parsed, context);
  const repairedOutput = `${JSON.stringify(spec, null, 2)}\n`;
  const originalOutput = `${JSON.stringify(parsed, null, 2)}\n`;
  return {
    repaired: repairs.length > 0 && repairedOutput !== originalOutput,
    output: repairs.length > 0 ? repairedOutput : output,
    repairs,
    error: null
  };
}
