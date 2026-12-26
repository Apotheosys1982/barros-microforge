import fs from "node:fs/promises";
import path from "node:path";
import { applicationLayerHealth, writeApplicationLayerReceipt } from "./healthResolver.js";
import { loadRegistry, PROJECT_ROOT } from "./registryLoader.js";
import { runAgentToTestedChangeFlow, runSurfaceSpecToArtifactFlow } from "./flows.js";
import { runWorkerRegistrySync } from "./sync/workerRegistrySync.js";

const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");

async function writeMarkdown(filePath, lines) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

function table(rows) {
  return rows.length ? rows : ["- none"];
}

export async function writeApplicationLayerReports(results = {}) {
  const registry = await loadRegistry({ failClosed: false });
  const health = results.health || await applicationLayerHealth();
  const sync = results.sync || await runWorkerRegistrySync({ apply: false });
  const surfaceFlow = results.surfaceFlow || await runSurfaceSpecToArtifactFlow();
  const agentFlow = results.agentFlow || await runAgentToTestedChangeFlow();

  const reportPaths = {};
  reportPaths.hardening = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_HARDENING_REPORT.md"), [
    "# Application Layer Hardening Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Summary",
    "",
    "- MicroForge now has a canonical, versioned operational registry under `application-layer/registry/`.",
    "- The registry separates workers, providers, modes, tools, actions, compilers, policies, validators, artifacts, receipts, resources, and relationships.",
    "- The model layer remains separate from the application layer: Modelfiles describe worker identity; AGENTS.md describes workspace doctrine; receipts and artifacts remain evidence.",
    "",
    "## Current Result",
    "",
    `- Registry valid: ${health.registryValid}`,
    `- Drift count: ${health.driftCount}`,
    `- Broken relationships: ${health.brokenRelationshipCount}`,
    `- SurfaceSpec flow: ${surfaceFlow.ok ? "passed" : "review"}`,
    `- Agent fixture flow: ${agentFlow.ok ? "passed" : "review"}`,
    "",
    "## Not Palantir",
    "",
    "This is not an ontology platform, enterprise RBAC system, or generic graph. It is a local operational authority for what MicroForge can safely resolve and execute."
  ]);
  reportPaths.schema = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_SCHEMA_REPORT.md"), [
    "# Application Layer Schema Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Registry status: ${registry.validation.status}`,
    "",
    "## Checks",
    "",
    ...registry.validation.checks.map((check) => `- ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`)
  ]);
  reportPaths.registry = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_REGISTRY_REPORT.md"), [
    "# Application Layer Registry Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Object Counts",
    "",
    ...Object.entries(health.objectCounts).map(([type, count]) => `- ${type}: ${count}`),
    "",
    `Relationships: ${health.relationshipCount}`
  ]);
  reportPaths.policy = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_POLICY_REPORT.md"), [
    "# Application Layer Policy Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "- Unknown bindings fail closed.",
    "- Cloud completion requires explicit enablement.",
    "- Heavy workers require deliberate selection.",
    "- Compiler actions require validated input and receipt lineage.",
    "- Agent file changes require a writable scope.",
    "",
    "## Surface Export Policy",
    "",
    "```json",
    JSON.stringify(surfaceFlow.policy || {}, null, 2),
    "```",
    "",
    "## Agent Fixture Policy",
    "",
    "```json",
    JSON.stringify(agentFlow.policy || {}, null, 2),
    "```"
  ]);
  reportPaths.drift = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_DRIFT_REPORT.md"), [
    "# Application Layer Drift Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Status: ${sync.ok ? "passed" : "review"}`,
    "",
    "## Provider Config",
    "",
    ...table(sync.providerConfig.checks.map((check) => `- ${check.matches ? "PASS" : "DRIFT"} ${check.workerId}: registry=${check.registryModel} config=${check.configModel}`)),
    "",
    "## Pi Model Sync",
    "",
    `Default matches: ${sync.pi.defaultMatches}`,
    `Missing models: ${sync.pi.missingModels.map((model) => model.id).join(", ") || "none"}`,
    "",
    "## Ollama Inventory",
    "",
    ...table(sync.ollama.checks.map((check) => `- ${check.installed ? "PASS" : check.expectedInstalled ? "MISSING" : "UNAVAILABLE"} ${check.workerId}: ${check.model}`))
  ]);
  reportPaths.surfaceFlow = await writeMarkdown(path.join(REPORTS_DIR, "SURFACESPEC_TO_ARTIFACT_FLOW_REPORT.md"), [
    "# SurfaceSpec To Artifact Flow Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "```json",
    JSON.stringify(surfaceFlow, null, 2),
    "```"
  ]);
  reportPaths.agentFlow = await writeMarkdown(path.join(REPORTS_DIR, "AGENT_TO_TESTED_CHANGE_FLOW_REPORT.md"), [
    "# Agent To Tested Change Flow Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "```json",
    JSON.stringify(agentFlow, null, 2),
    "```"
  ]);
  reportPaths.sync = await writeMarkdown(path.join(REPORTS_DIR, "WORKER_PROVIDER_SYNC_REPORT.md"), [
    "# Worker Provider Sync Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "```json",
    JSON.stringify(sync, null, 2),
    "```"
  ]);
  reportPaths.security = await writeMarkdown(path.join(REPORTS_DIR, "APPLICATION_LAYER_SECURITY_REPORT.md"), [
    "# Application Layer Security Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "- Registry validation checks for secret-shaped values.",
    "- Bridge remains localhost-only; no new public server was added.",
    "- Pi sync apply backs up user config and never deletes models.",
    "- No cloud provider is enabled by registry presence alone.",
    "- No destructive action is allowed without policy confirmation."
  ]);

  const result = {
    ok: Boolean(registry.validation.ok && health.ok && sync.ok && surfaceFlow.ok && agentFlow.ok),
    reportPaths,
    health,
    surfaceFlow,
    agentFlow,
    sync
  };
  result.receiptPath = await writeApplicationLayerReceipt("application-layer-hardening", result);
  return result;
}
