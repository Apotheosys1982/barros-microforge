import fs from "node:fs/promises";
import path from "node:path";
import { loadRegistry, PROJECT_ROOT } from "../registryLoader.js";
import { ollamaInventoryCheck } from "./ollamaInventoryCheck.js";
import { piModelSync } from "./piModelSync.js";
import { providerConfigSync } from "./providerConfigSync.js";

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function writeSyncReceipt(result) {
  const receiptPath = path.join(PROJECT_ROOT, "receipts", `application-layer-sync-${stamp()}.md`);
  await fs.mkdir(path.dirname(receiptPath), { recursive: true });
  await fs.writeFile(receiptPath, [
    "# Application Layer Worker Sync Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "review"}`,
    `Apply: ${result.apply}`,
    "",
    "```json",
    JSON.stringify(result, null, 2),
    "```"
  ].join("\n") + "\n", "utf8");
  return receiptPath;
}

export async function runWorkerRegistrySync({ apply = false } = {}) {
  const registry = await loadRegistry({ failClosed: false });
  const result = {
    ok: false,
    apply,
    registryValid: registry.validation.ok,
    ollama: await ollamaInventoryCheck(registry),
    providerConfig: await providerConfigSync(registry),
    pi: await piModelSync({ registry, apply })
  };
  result.ok = Boolean(result.registryValid && result.ollama.ok && result.providerConfig.ok && result.pi.ok);
  result.receiptPath = await writeSyncReceipt(result);
  return result;
}
