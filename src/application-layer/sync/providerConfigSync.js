import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../registryLoader.js";

export async function providerConfigSync(registry) {
  const providersPath = path.join(PROJECT_ROOT, "config", "providers.json");
  const config = JSON.parse(await fs.readFile(providersPath, "utf8"));
  const configured = config.providers || {};
  const checks = [];
  for (const worker of registry.objects.worker || []) {
    const providerId = worker.metadata?.microforgeProvider;
    if (!providerId || !configured[providerId]) continue;
    checks.push({
      workerId: worker.id,
      providerId,
      registryModel: worker.metadata.ollamaModel || worker.metadata.model || null,
      configModel: configured[providerId].defaultModel || null,
      matches: !worker.metadata.ollamaModel || configured[providerId].defaultModel === worker.metadata.ollamaModel
    });
  }
  return {
    ok: checks.every((check) => check.matches),
    providersPath,
    checks
  };
}
