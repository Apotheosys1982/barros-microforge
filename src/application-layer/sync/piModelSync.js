import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const PI_MODELS_PATH = path.join(os.homedir(), ".pi", "agent", "models.json");
const PI_SETTINGS_PATH = path.join(os.homedir(), ".pi", "agent", "settings.json");

function redact(value) {
  return JSON.parse(JSON.stringify(value, (key, nested) => (
    /(api|key|token|secret|password|maxTokens)/i.test(key) ? "[REDACTED]" : nested
  )));
}

async function readJsonIfExists(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

async function backup(filePath) {
  const backupPath = `${filePath}.microforge-app-layer-${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
  await fs.copyFile(filePath, backupPath);
  return backupPath;
}

export async function piModelSync({ registry, apply = false } = {}) {
  if (process.env.MICROFORGE_PI_SYNC !== "1" || process.env.MICROFORGE_MODEL_FREE === "1") {
    return {ok:false, apply:false, status:"disabled", missingModels:[], defaultMatches:null, checks:[], reason:"Pi sync requires deliberate operator opt-in."};
  }
  const models = await readJsonIfExists(PI_MODELS_PATH);
  const settings = await readJsonIfExists(PI_SETTINGS_PATH);
  const desiredWorkers = (registry.objects.worker || [])
    .filter((worker) => worker.metadata?.piModel === true && worker.metadata?.ollamaModel)
    .map((worker) => ({
      id: worker.metadata.ollamaModel,
      name: worker.displayName,
      contextWindow: worker.metadata.contextWindowTarget || 8192
    }));
  const currentOllamaModels = models?.providers?.ollama?.models || [];
  const currentIds = new Set(currentOllamaModels.map((model) => model.id));
  const missing = desiredWorkers.filter((worker) => !currentIds.has(worker.id));
  const defaultExpected = "factforge-qwen:v3-8k";
  const defaultMatches = settings?.defaultProvider === "ollama" && settings?.defaultModel === defaultExpected;

  const result = {
    ok: missing.length === 0 && defaultMatches,
    apply,
    paths: {
      models: PI_MODELS_PATH,
      settings: PI_SETTINGS_PATH
    },
    current: {
      models: redact(models || {}),
      settings: redact(settings || {})
    },
    desiredModels: desiredWorkers,
    missingModels: missing,
    defaultExpected,
    defaultMatches,
    backups: [],
    changed: false
  };

  if (!apply || !models || !settings) return result;

  result.backups.push(await backup(PI_MODELS_PATH));
  result.backups.push(await backup(PI_SETTINGS_PATH));
  for (const worker of missing) {
    models.providers.ollama.models.push({
      id: worker.id,
      name: `${worker.name} (Ollama Local)`,
      reasoning: false,
      input: ["text"],
      contextWindow: worker.contextWindow,
      maxTokens: 4096,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
    });
  }
  settings.defaultProvider = "ollama";
  settings.defaultModel = defaultExpected;
  await fs.writeFile(PI_MODELS_PATH, `${JSON.stringify(models, null, 2)}\n`, "utf8");
  await fs.writeFile(PI_SETTINGS_PATH, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  result.changed = missing.length > 0 || !defaultMatches;
  return result;
}
