import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const USER_PROVIDER_ENV = path.join(os.homedir(), ".config", "local-micro-worker-router", "providers.env");

let loaded = false;
let loadSummary = [];

function cleanEnvValue(value) {
  return String(value || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/\\+$/g, "")
    .trim();
}

function setIfMissing(name, value, source, summary) {
  const cleaned = cleanEnvValue(value);
  if (!/^(?:APFEL|OLLAMA|FACTFORGE|QWEN|ORNITH|GEMMA4|DEEPSEEK|OPENROUTER|NIM|NVIDIA|CLOUD|OMNIROUTE|NINEROUTER|NINE_ROUTER|LOCAL_GATEWAY|OPENAI|ROUTER|MODEL)_/.test(name) || !cleaned || process.env[name]) return;
  process.env[name] = cleaned;
  summary.push({ name, source });
}

function parseEnvText(text, source, summary) {
  for (const line of String(text || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Z][A-Z0-9_]+)\s*=\s*(.+)$/);
    if (!match) continue;
    setIfMissing(match[1], match[2], source, summary);
  }
}


async function readIfPresent(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

export async function loadLocalProviderEnv() {
  if (loaded) return loadSummary;
  loaded = true;
  const summary = [];
  const extraSources = process.env.LOCAL_MICRO_WORKER_ENV_FILE
    ? process.env.LOCAL_MICRO_WORKER_ENV_FILE.split(path.delimiter).filter(Boolean)
    : [];
  const sources = [
    ...extraSources,
    ...(extraSources.length ? [] : [USER_PROVIDER_ENV])
  ];

  for (const source of sources) {
    const text = await readIfPresent(source);
    if (!text) continue;
    parseEnvText(text, source, summary);
  }

  if (!process.env.NVIDIA_NIM_API_KEY && process.env.NIM_API_KEY) {
    process.env.NVIDIA_NIM_API_KEY = process.env.NIM_API_KEY;
    summary.push({ name: "NVIDIA_NIM_API_KEY", source: "NIM_API_KEY alias" });
  }

  loadSummary = summary;
  return loadSummary;
}
