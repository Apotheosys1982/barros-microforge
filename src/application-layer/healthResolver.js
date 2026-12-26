import fs from "node:fs/promises";
import path from "node:path";
import { commandExists } from "../providers/types.js";
import { resolveAuthority } from "./authorityResolver.js";
import { loadRegistry, PROJECT_ROOT } from "./registryLoader.js";
import { ollamaInventoryCheck } from "./sync/ollamaInventoryCheck.js";
import { providerConfigSync } from "./sync/providerConfigSync.js";

export async function applicationLayerHealth() {
  const registry = await loadRegistry({ failClosed: false });
  const authorityChecks = [];
  for (const [type, objects] of Object.entries(registry.objects)) {
    for (const object of objects) {
      authorityChecks.push({ type, id: object.id, ...(await resolveAuthority(object)) });
    }
  }
  const commandChecks = registry.validation.capabilities;
  const brokenRelationships = registry.validation.checks.filter((check) => !check.ok && check.name.startsWith("relationship:"));
  const missingPaths = authorityChecks.flatMap((check) => (
    check.bindings.filter((binding) => binding.required && !binding.exists).map((binding) => ({
      objectType: check.type,
      objectId: check.id,
      path: binding.path
    }))
  ));
  const ollama = await ollamaInventoryCheck(registry);
  const providerConfig = await providerConfigSync(registry);
  return {
    ok: Boolean(registry.validation.ok && missingPaths.length === 0 && commandChecks.every((check) => !check.required || check.found) && providerConfig.ok),
    optionalWorkerInventory: ollama.status === "disabled" ? "disabled" : !ollama.available ? "unavailable" : ollama.ok ? "available" : "drift",
    applicationLayerVersion: registry.applicationLayerVersion,
    registryValid: registry.validation.ok,
    objectCounts: Object.fromEntries(Object.entries(registry.objects).map(([type, objects]) => [type, objects.length])),
    relationshipCount: registry.relationships.length,
    brokenRelationshipCount: brokenRelationships.length,
    driftCount: providerConfig.checks.filter((check) => !check.matches).length + ollama.checks.filter((check) => check.expectedInstalled && !check.installed).length,
    missingPaths,
    commandChecks,
    ollama,
    providerConfig,
    reportHints: [
      path.join(PROJECT_ROOT, "reports", "APPLICATION_LAYER_HARDENING_REPORT.md"),
      path.join(PROJECT_ROOT, "reports", "APPLICATION_LAYER_DRIFT_REPORT.md")
    ]
  };
}

export async function writeApplicationLayerReceipt(name, result) {
  const receiptPath = path.join(PROJECT_ROOT, "receipts", `${name}-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
  await fs.mkdir(path.dirname(receiptPath), { recursive: true });
  await fs.writeFile(receiptPath, [
    `# ${name.replace(/-/g, " ")} Receipt`,
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    "",
    "```json",
    JSON.stringify(result, null, 2),
    "```"
  ].join("\n") + "\n", "utf8");
  return receiptPath;
}
