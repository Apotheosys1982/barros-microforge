import fs from "node:fs/promises";
import path from "node:path";
import {
  ACTION_TYPES,
  FIELD_TYPES,
  PROVIDER_NAMES,
  SECTION_TYPES,
  SURFACE_SPEC_REQUIRED_KEYS,
  SURFACE_SPEC_VERSION,
  SURFACE_TYPES
} from "./surfaceSpecContract.js";

function kebab(value) {
  return /^[a-z0-9][a-z0-9-]{1,120}$/.test(String(value || ""));
}

function snake(value) {
  return /^[a-z][a-z0-9_]{0,120}$/.test(String(value || ""));
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasKeys(value, keys) {
  return keys.filter((key) => !Object.hasOwn(value, key));
}

function add(checks, name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
}

function compactString(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeFieldText(value) {
  return compactString(value)
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an|field|fields|for|with|including|include|collect|capture|ask|asks|request|requests)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueByNormalized(fields) {
  const seen = new Set();
  const result = [];
  for (const field of fields) {
    if (!field.normalized || seen.has(field.normalized)) continue;
    seen.add(field.normalized);
    result.push(field);
  }
  return result;
}

function cleanRequestedField(value) {
  return compactString(value)
    .replace(/\b(?:then|and then|to)\s+(?:produce|create|generate|send|show|render|return)\b.*$/i, "")
    .replace(/\b(?:then|and then)\b.*$/i, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .replace(/[.。]+$/g, "")
    .trim();
}

function fieldAliases(normalized) {
  const aliases = new Set([normalized]);
  const text = ` ${normalized} `;
  const add = (value) => aliases.add(normalizeFieldText(value));

  if (/\b(?:full\s+)?name\b/.test(text)) {
    add("name");
    add("full name");
  }
  if (/\b(?:phone|mobile|telephone|cell)\b/.test(text)) {
    add("phone");
    add("phone number");
    add("mobile");
  }
  if (/\bemail\b/.test(text)) {
    add("email");
    add("email address");
  }
  if (/\b(?:availability|available|schedule)\b/.test(text)) {
    add("availability");
    add("schedule");
  }
  if (/\bexperience\b/.test(text)) {
    add("experience");
    add("dispatch experience");
    add("dispatcher experience");
  }
  if (/\b(?:typing\s+speed|wpm|words\s+per\s+minute)\b/.test(text)) {
    add("typing speed");
    add("wpm");
    add("words per minute");
  }
  if (/\b(?:notes|note|comments|comment|message)\b/.test(text)) {
    add("notes");
    add("comments");
    add("message");
  }
  return [...aliases].filter(Boolean);
}

function splitRequestedFieldList(segment) {
  const cleaned = cleanRequestedField(segment)
    .replace(/\s*&\s*/g, ", ")
    .replace(/\s*\/\s*/g, ", ")
    .replace(/\s*;\s*/g, ", ")
    .replace(/\s*,\s*and\s+/gi, ", ")
    .replace(/\s+and\s+/gi, ", ");
  return cleaned
    .split(",")
    .map((field) => cleanRequestedField(field))
    .filter((field) => {
      const normalized = normalizeFieldText(field);
      if (!normalized) return false;
      const wordCount = normalized.split(" ").length;
      if (wordCount > 5) return false;
      return !/\b(?:receipt|review|surface|workflow|page|form|confirmation|operator|business|lead capture)\b/.test(normalized);
    })
    .map((field) => {
      const normalized = normalizeFieldText(field);
      return {
        label: field,
        normalized,
        aliases: fieldAliases(normalized)
      };
    });
}

export function extractRequestedFieldsFromInstruction(instruction) {
  const text = compactString(instruction);
  if (!text) return [];
  const patterns = [
    /\bfields?\s+(?:for|including|include)\s+([^.;\n]+)/gi,
    /\bwith\s+fields?\s+(?:for|including)?\s*([^.;\n]+)/gi,
    /\binclude\s+fields?\s+(?:for|including)?\s*([^.;\n]+)/gi,
    /\b(?:should\s+)?collect(?:s|ing)?\s+([^.;\n]+)/gi,
    /\b(?:should\s+)?captur(?:e|es|ing)\s+([^.;\n]+)/gi,
    /\b(?:ask|asks|request|requests)\s+for\s+([^.;\n]+)/gi
  ];
  const requested = [];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      requested.push(...splitRequestedFieldList(match[1]));
    }
  }
  return uniqueByNormalized(requested);
}

function generatedFieldIndex(fields) {
  if (!Array.isArray(fields)) return [];
  return fields
    .filter(isObject)
    .map((field) => [
      field.name,
      field.label,
      field.storage_key
    ].map(normalizeFieldText).filter(Boolean));
}

function fieldMatchesRequested(generatedFields, requestedField) {
  const aliases = requestedField.aliases?.length ? requestedField.aliases : [requestedField.normalized];
  return generatedFields.some((generatedParts) => aliases.some((alias) => {
    const aliasTokens = alias.split(" ").filter(Boolean);
    if (!aliasTokens.length) return false;
    return generatedParts.some((part) => (
      part === alias ||
      part.includes(alias) ||
      alias.includes(part) ||
      aliasTokens.every((token) => part.split(" ").includes(token))
    ));
  }));
}

function validateRequiredObject(checks, object, key, requiredKeys) {
  const value = object?.[key];
  add(checks, `surface_${key}_object`, isObject(value), `${key} must be an object.`);
  if (!isObject(value)) return;
  for (const missing of hasKeys(value, requiredKeys)) {
    add(checks, `surface_${key}_missing:${missing}`, false, `${key}.${missing} is required.`);
  }
}

export function validateSurfaceSpecObject(spec, context = {}) {
  const checks = [];

  add(checks, "surface_root_object", isObject(spec), "SurfaceSpec root must be a JSON object.");
  if (!isObject(spec)) {
    return finish(checks);
  }

  for (const key of SURFACE_SPEC_REQUIRED_KEYS) {
    add(checks, `surface_required:${key}`, Object.hasOwn(spec, key), `${key} is required.`);
  }

  add(checks, "surface_spec_version", spec.spec_version === SURFACE_SPEC_VERSION, "spec_version must equal 0.1.");
  add(checks, "surface_id_kebab_case", kebab(spec.surface_id), "surface_id must be kebab-case.");
  add(checks, "surface_type_allowed", SURFACE_TYPES.includes(spec.surface_type), "surface_type must be an allowed enum value.");
  if (spec.surface_type === "other") {
    add(
      checks,
      "surface_other_reason",
      Boolean(spec.metadata?.other_surface_type_reason),
      "surface_type=other requires metadata.other_surface_type_reason."
    );
  }
  add(checks, "surface_title_non_empty", typeof spec.title === "string" && spec.title.trim().length > 0, "title must be non-empty.");
  add(checks, "surface_purpose_non_empty", typeof spec.purpose === "string" && spec.purpose.trim().length > 0, "purpose must be non-empty.");

  validateRequiredObject(checks, spec, "audience", ["primary_user", "buyer_or_operator", "context"]);
  validateRequiredObject(checks, spec, "business_context", ["industry", "use_case", "offer", "trust_problem"]);
  validateRequiredObject(checks, spec, "primary_outcome", ["user_action", "business_result", "success_state"]);
  validateRequiredObject(checks, spec, "inputs", ["natural_language_request", "source_notes", "assumptions", "missing_info"]);
  validateRequiredObject(checks, spec, "outputs", ["display", "files", "storage", "notifications"]);
  validateRequiredObject(checks, spec, "receipt", ["enabled", "receipt_title", "include_fields", "include_timestamp", "include_status", "status_values"]);
  validateRequiredObject(checks, spec, "security_boundaries", ["no_credentials", "no_sensitive_data_required", "human_review_required", "notes"]);
  validateRequiredObject(checks, spec, "compiler_targets", ["php", "static_preview", "cloudflare_later", "netlify_static_later"]);
  validateRequiredObject(checks, spec, "metadata", ["tags", "keywords", "created_by_provider", "needs_big_model_review"]);

  add(checks, "surface_inputs_source_notes_array", Array.isArray(spec.inputs?.source_notes), "inputs.source_notes must be an array.");
  add(checks, "surface_inputs_assumptions_array", Array.isArray(spec.inputs?.assumptions), "inputs.assumptions must be an array.");
  add(checks, "surface_inputs_missing_info_array", Array.isArray(spec.inputs?.missing_info), "inputs.missing_info must be an array.");

  validateFields(checks, spec.fields);
  validateRequestFidelity(checks, spec, context);
  validateSections(checks, spec.sections);
  validateActions(checks, spec.actions);
  validateValidationRules(checks, spec.validation_rules);

  add(checks, "surface_receipt_enabled_boolean", typeof spec.receipt?.enabled === "boolean", "receipt.enabled must be boolean.");
  add(checks, "surface_receipt_include_fields_array", Array.isArray(spec.receipt?.include_fields), "receipt.include_fields must be an array.");
  add(checks, "surface_receipt_status_values_array", Array.isArray(spec.receipt?.status_values), "receipt.status_values must be an array.");
  add(checks, "surface_security_no_credentials", spec.security_boundaries?.no_credentials === true, "security_boundaries.no_credentials must be true.");
  add(checks, "surface_security_no_sensitive", spec.security_boundaries?.no_sensitive_data_required === true, "security_boundaries.no_sensitive_data_required must be true.");
  add(checks, "surface_security_human_review", spec.security_boundaries?.human_review_required === true, "security_boundaries.human_review_required must be true.");
  add(checks, "surface_compiler_php_boolean", typeof spec.compiler_targets?.php === "boolean", "compiler_targets.php must be boolean.");
  add(checks, "surface_compiler_static_preview_boolean", typeof spec.compiler_targets?.static_preview === "boolean", "compiler_targets.static_preview must be boolean.");
  add(checks, "surface_metadata_tags_array", Array.isArray(spec.metadata?.tags), "metadata.tags must be an array.");
  add(checks, "surface_metadata_keywords_array", Array.isArray(spec.metadata?.keywords), "metadata.keywords must be an array.");
  add(checks, "surface_metadata_provider", PROVIDER_NAMES.includes(spec.metadata?.created_by_provider), "metadata.created_by_provider must be a known provider.");
  add(checks, "surface_metadata_review_boolean", typeof spec.metadata?.needs_big_model_review === "boolean", "metadata.needs_big_model_review must be boolean.");

  return finish(checks);
}

function validateRequestFidelity(checks, spec, context = {}) {
  const instruction = compactString(context.naturalLanguageRequest || spec.inputs?.natural_language_request);
  const requestedFields = extractRequestedFieldsFromInstruction(instruction);
  add(
    checks,
    "surface_request_fidelity_instruction",
    true,
    requestedFields.length
      ? `Detected requested fields: ${requestedFields.map((field) => field.label).join(", ")}`
      : "No explicit requested field list detected."
  );
  if (!requestedFields.length) return;

  const generatedFields = generatedFieldIndex(spec.fields);
  const missingFields = [];
  for (const requestedField of requestedFields) {
    const ok = fieldMatchesRequested(generatedFields, requestedField);
    add(
      checks,
      `surface_request_fidelity_field:${requestedField.normalized.replace(/\s+/g, "_")}`,
      ok,
      ok
        ? `Requested field present: ${requestedField.label}`
        : `Missing requested field: ${requestedField.label}. Expected a match in fields[].name, fields[].label, or fields[].storage_key.`
    );
    if (!ok) missingFields.push(requestedField.label);
  }
  add(
    checks,
    "surface_request_fidelity_missing_fields",
    missingFields.length === 0,
    missingFields.length
      ? `Missing requested fields: ${missingFields.join(", ")}`
      : "All requested fields are represented in fields[].name, fields[].label, or fields[].storage_key."
  );
}

function validateFields(checks, fields) {
  add(checks, "surface_fields_array", Array.isArray(fields), "fields must be an array.");
  if (!Array.isArray(fields)) return;
  add(checks, "surface_fields_non_empty", fields.length > 0, "fields must contain at least one field.");
  fields.forEach((field, index) => {
    add(checks, `surface_field_${index}_object`, isObject(field), `fields[${index}] must be an object.`);
    if (!isObject(field)) return;
    for (const key of ["field_id", "name", "label", "type", "required", "validation", "storage_key"]) {
      add(checks, `surface_field_${index}_required:${key}`, Object.hasOwn(field, key), `fields[${index}].${key} is required.`);
    }
    add(checks, `surface_field_${index}_id`, kebab(field.field_id), `fields[${index}].field_id must be kebab-case.`);
    add(checks, `surface_field_${index}_type`, FIELD_TYPES.includes(field.type), `fields[${index}].type must be allowed.`);
    add(checks, `surface_field_${index}_required_boolean`, typeof field.required === "boolean", `fields[${index}].required must be boolean.`);
    add(checks, `surface_field_${index}_validation_object`, isObject(field.validation), `fields[${index}].validation must be an object.`);
    add(checks, `surface_field_${index}_validation_rules`, Array.isArray(field.validation?.rules), `fields[${index}].validation.rules must be an array.`);
    add(checks, `surface_field_${index}_storage_key`, snake(field.storage_key), `fields[${index}].storage_key must be snake_case.`);
  });
}

function validateSections(checks, sections) {
  add(checks, "surface_sections_array", Array.isArray(sections), "sections must be an array.");
  if (!Array.isArray(sections)) return;
  add(checks, "surface_sections_non_empty", sections.length > 0, "sections must contain at least one section.");
  sections.forEach((section, index) => {
    add(checks, `surface_section_${index}_object`, isObject(section), `sections[${index}] must be an object.`);
    if (!isObject(section)) return;
    for (const key of ["section_id", "section_type", "heading"]) {
      add(checks, `surface_section_${index}_required:${key}`, Object.hasOwn(section, key), `sections[${index}].${key} is required.`);
    }
    add(checks, `surface_section_${index}_id`, kebab(section.section_id), `sections[${index}].section_id must be kebab-case.`);
    add(checks, `surface_section_${index}_type`, SECTION_TYPES.includes(section.section_type), `sections[${index}].section_type must be allowed.`);
  });
}

function validateActions(checks, actions) {
  add(checks, "surface_actions_array", Array.isArray(actions), "actions must be an array.");
  if (!Array.isArray(actions)) return;
  add(checks, "surface_actions_non_empty", actions.length > 0, "actions must contain at least one action.");
  actions.forEach((action, index) => {
    add(checks, `surface_action_${index}_object`, isObject(action), `actions[${index}] must be an object.`);
    if (!isObject(action)) return;
    for (const key of ["action_id", "label", "action_type", "target", "success_message"]) {
      add(checks, `surface_action_${index}_required:${key}`, Object.hasOwn(action, key), `actions[${index}].${key} is required.`);
    }
    add(checks, `surface_action_${index}_id`, kebab(action.action_id), `actions[${index}].action_id must be kebab-case.`);
    add(checks, `surface_action_${index}_type`, ACTION_TYPES.includes(action.action_type), `actions[${index}].action_type must be allowed.`);
  });
}

function validateValidationRules(checks, rules) {
  add(checks, "surface_validation_rules_array", Array.isArray(rules), "validation_rules must be an array.");
  if (!Array.isArray(rules)) return;
  add(checks, "surface_validation_rules_non_empty", rules.length > 0, "validation_rules must contain at least one rule.");
  rules.forEach((rule, index) => {
    add(checks, `surface_rule_${index}_object`, isObject(rule), `validation_rules[${index}] must be an object.`);
    if (!isObject(rule)) return;
    for (const key of ["rule_id", "applies_to", "rule", "blocking", "message"]) {
      add(checks, `surface_rule_${index}_required:${key}`, Object.hasOwn(rule, key), `validation_rules[${index}].${key} is required.`);
    }
    add(checks, `surface_rule_${index}_id`, kebab(rule.rule_id), `validation_rules[${index}].rule_id must be kebab-case.`);
    add(checks, `surface_rule_${index}_blocking`, typeof rule.blocking === "boolean", `validation_rules[${index}].blocking must be boolean.`);
  });
}

function finish(checks) {
  const errors = checks.filter((check) => !check.ok).map((check) => `${check.name}: ${check.detail}`);
  return {
    ok: errors.length === 0,
    checks,
    errors
  };
}

export function validateSurfaceSpecText(output, context = {}) {
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch (error) {
    return {
      ok: false,
      checks: [{ name: "surface_json_parse", ok: false, detail: error.message }],
      errors: [`surface_json_parse: ${error.message}`]
    };
  }
  return validateSurfaceSpecObject(parsed, context);
}

export async function validateSurfaceSpecFile(filePath, context = {}) {
  const absolutePath = path.resolve(filePath);
  const output = await fs.readFile(absolutePath, "utf8");
  return {
    outputPath: absolutePath,
    ...validateSurfaceSpecText(output, context)
  };
}
