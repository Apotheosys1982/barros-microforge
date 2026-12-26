import os from "node:os";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateRegistry } from "./schemaValidator.js";
import { buildObjectIndex } from "./objectIndex.js";
import { buildRelationshipIndex } from "./relationshipIndex.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
export const WORKSPACE_ROOT = path.resolve(process.env.MICROFORGE_WORKSPACE || path.dirname(PROJECT_ROOT));

function expand(key, value) {
  if (typeof value !== "string") return value;
  const roots = { "@project": PROJECT_ROOT, "@workspace": WORKSPACE_ROOT, "@home": os.homedir() };
  return value.replace(/@(project|workspace|home)\b/g, token => roots[token]);
}
export const APPLICATION_LAYER_ROOT = path.join(PROJECT_ROOT, "application-layer");
export const REGISTRY_ROOT = path.join(APPLICATION_LAYER_ROOT, "registry");

export const REGISTRY_FILES = {
  workspace: "workspaces.json",
  project: "projects.json",
  worker: "workers.json",
  provider: "providers.json",
  modelProfile: "model-profiles.json",
  mode: "modes.json",
  contextSource: "context-sources.json",
  surfaceSpecType: "surface-spec-types.json",
  compiler: "compilers.json",
  tool: "tools.json",
  action: "actions.json",
  policy: "policies.json",
  artifactType: "artifact-types.json",
  validator: "validators.json",
  receiptType: "receipt-types.json",
  agentHarness: "agent-harnesses.json",
  escalationRoute: "escalation-routes.json",
  resourceProfile: "resource-profiles.json"
};

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"), expand);
}

export function registryPath(fileName) {
  return path.join(REGISTRY_ROOT, fileName);
}

export async function loadRegistry(options = {}) {
  const objects = {};
  const files = {};
  for (const [type, fileName] of Object.entries(REGISTRY_FILES)) {
    const filePath = registryPath(fileName);
    const data = await readJson(filePath);
    const entries = Array.isArray(data) ? data : data.objects || data[type] || [];
    objects[type] = entries;
    files[type] = filePath;
  }
  const relationshipsFile = registryPath("relationships.json");
  const relationshipsData = await readJson(relationshipsFile);
  const relationships = Array.isArray(relationshipsData) ? relationshipsData : relationshipsData.relationships || [];
  const registry = {
    applicationLayerVersion: "1.0.0",
    projectRoot: PROJECT_ROOT,
    workspaceRoot: WORKSPACE_ROOT,
    loadedAt: new Date().toISOString(),
    files: { ...files, relationships: relationshipsFile },
    objects,
    relationships
  };
  const validation = await validateRegistry(registry, options);
  if (!validation.ok && options.failClosed !== false) {
    const error = new Error(`Application layer registry is invalid: ${validation.errors.join("; ")}`);
    error.validation = validation;
    throw error;
  }
  return {
    ...registry,
    validation,
    objectIndex: buildObjectIndex(registry),
    relationshipIndex: buildRelationshipIndex(registry)
  };
}
