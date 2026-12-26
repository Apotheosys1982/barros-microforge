import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { commandExists } from "../providers/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const WORKSPACE_ROOT = path.resolve(process.env.MICROFORGE_WORKSPACE || path.dirname(PROJECT_ROOT));
const BASE_REQUIRED = ["id", "schemaVersion", "displayName", "description", "status", "sourceOfTruth", "authoritativePaths", "tags", "metadata"];
const STATUS = new Set(["active", "draft", "unavailable", "deprecated"]);
const ID_PATTERN = /^[a-z][a-z0-9_.:-]*$/;
const HOME_ROOT = os.homedir();
const LOCAL_AUTHORITY_ROOTS = [
  PROJECT_ROOT,
  WORKSPACE_ROOT,
  path.join(HOME_ROOT, ".codex"),
  path.join(HOME_ROOT, ".agents"),
  path.join(HOME_ROOT, ".pi"),
  path.join(HOME_ROOT, ".ollama")
];
const RELATIONSHIP_TYPES = new Set([
  "workspace_contains_project",
  "project_exposes_source",
  "worker_served_by_provider",
  "worker_uses_model_profile",
  "worker_allowed_in_mode",
  "mode_permits_action",
  "context_source_supports_project",
  "surface_spec_targets_compiler",
  "compiler_consumes_schema",
  "compiler_produces_artifact_type",
  "artifact_validated_by_validator",
  "action_executed_by_tool",
  "action_governed_by_policy",
  "agent_harness_uses_worker",
  "receipt_records_action",
  "escalation_route_promotes_worker",
  "resource_profile_constrains_worker",
  "validator_checks_artifact_type"
]);

function add(checks, name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
}

function hasSecretShape(value) {
  const text = JSON.stringify(value);
  return /(sk-proj-|sk-[A-Za-z0-9_-]{20,}|nvapi-[A-Za-z0-9_-]{20,}|OPENROUTER_API_KEY\s*[:=]\s*[^"]|NVIDIA_NIM_API_KEY\s*[:=]\s*[^"])/.test(text);
}

function allObjects(registry) {
  return Object.entries(registry.objects).flatMap(([type, objects]) => objects.map((object) => ({ type, object })));
}

function objectKey(type, id) {
  return `${type}:${id}`;
}

// Canonicalize the nearest existing ancestor, even for absent optional assets.
// Registry data cannot grant itself additional roots.
function canonical(location) {
  let at = location;
  while (true) {
    try {
      return path.resolve(fs.realpathSync(at), path.relative(at, location));
    } catch (error) {
      if (error.code !== "ENOENT" || path.dirname(at) === at) return null;
      try { if (fs.lstatSync(at).isSymbolicLink()) return null; }
      catch (failure) { if (failure.code !== "ENOENT") return null; }
      at = path.dirname(at);
    }
  }
}

export async function validateRegistry(registry) {
  const checks = [];
  const ids = new Map();
  const authorityRoots = LOCAL_AUTHORITY_ROOTS.map(canonical).filter(Boolean);

  for (const { type, object } of allObjects(registry)) {
    add(checks, `${type}:${object.id || "missing"}:object`, Boolean(object && typeof object === "object" && !Array.isArray(object)), `${type} entry must be an object.`);
    for (const key of BASE_REQUIRED) {
      add(checks, `${type}:${object.id || "missing"}:required:${key}`, Object.hasOwn(object, key), `${type}.${key} is required.`);
    }
    add(checks, `${type}:${object.id || "missing"}:id`, typeof object.id === "string" && ID_PATTERN.test(object.id), "id must be stable lowercase machine id.");
    add(checks, `${type}:${object.id || "missing"}:status`, STATUS.has(object.status), "status must be active, draft, unavailable, or deprecated.");
    add(checks, `${type}:${object.id || "missing"}:authoritative_paths`, Array.isArray(object.authoritativePaths), "authoritativePaths must be an array.");
    add(checks, `${type}:${object.id || "missing"}:tags`, Array.isArray(object.tags), "tags must be an array.");
    add(checks, `${type}:${object.id || "missing"}:metadata`, Boolean(object.metadata && typeof object.metadata === "object" && !Array.isArray(object.metadata)), "metadata must be an object.");
    add(checks, `${type}:${object.id || "missing"}:no_secret_shape`, !hasSecretShape(object), "registry entries must not contain secrets.");

    const key = objectKey(type, object.id);
    if (ids.has(key)) {
      add(checks, `${type}:${object.id}:duplicate`, false, `Duplicate object id ${key}.`);
    } else {
      ids.set(key, object);
    }

    for (const binding of object.authoritativePaths || []) {
      const rawPath = typeof binding === "string" ? binding : binding.path;
      const resolved = typeof rawPath === "string" && rawPath && !rawPath.startsWith("~")
        ? canonical(path.resolve(PROJECT_ROOT, rawPath)) : null;
      const pathIsAllowed = resolved && authorityRoots.some(root => resolved === root || resolved.startsWith(root + path.sep));
      add(checks, type + ":" + object.id + ":path_scope:" + rawPath, Boolean(pathIsAllowed), "Path must be under a configured authority root.");
      if (pathIsAllowed && binding.required !== false) {
        add(checks, type + ":" + object.id + ":required_path:" + rawPath, fs.existsSync(resolved), "Required authority is missing.");
      }
    }
  }

  for (const relationship of registry.relationships || []) {
    const id = relationship.id || "missing";
    add(checks, `relationship:${id}:type`, RELATIONSHIP_TYPES.has(relationship.type), "relationship type must be known.");
    add(checks, `relationship:${id}:from`, ids.has(objectKey(relationship.fromType, relationship.fromId)), `from object must exist: ${relationship.fromType}:${relationship.fromId}`);
    add(checks, `relationship:${id}:to`, ids.has(objectKey(relationship.toType, relationship.toId)), `to object must exist: ${relationship.toType}:${relationship.toId}`);
    add(checks, `relationship:${id}:evidence`, Boolean(relationship.evidence), "relationship must include evidence.");
    add(checks, `relationship:${id}:no_secret_shape`, !hasSecretShape(relationship), "relationships must not contain secrets.");
  }

  const toolObjects = registry.objects.tool || [];
  const capabilities = [];
  for (const tool of toolObjects) {
    const command = tool.metadata?.command;
    const required = ["microforge_cli","embedded_terminal"].includes(tool.id) || tool.metadata?.requirement !== "optional";
    const enabled = tool.status === "active";
    const found = Boolean(enabled && command && await commandExists(command));
    const state = !enabled ? "disabled" : found ? "available" : "unavailable";
    capabilities.push({toolId:tool.id, command, required, state, found});
    add(checks, "tool:" + tool.id + ":command_available", !required || found, "A required tool must be enabled and installed.");
  }
  for (const [id, command] of [["microforge_cli","npm"],["embedded_terminal","zsh"]]) {
    add(checks, "tool:" + id + ":binding", capabilities.some(t => t.toolId === id && t.command === command), "Required tool binding absent.");
  }

  const failed = checks.filter((check) => !check.ok);
  return {
    ok: failed.length === 0,
    status: failed.length ? "failed" : "passed",
    checks,
    capabilities,
    errors: failed.map((check) => `${check.name}: ${check.detail}`)
  };
}
