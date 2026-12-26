import { fetchJson, summarizeError } from "./types.js";

const DEFAULT_MODEL = "qwen2.5:1.5b";
const OLLAMA_BASE_URL = "http://localhost:11434";

async function probeOllama() {
  const result = await fetchJson(`${OLLAMA_BASE_URL}/api/tags`, {}, 1800);
  const modelDetails = Array.isArray(result.data?.models)
    ? result.data.models
        .map((item) => ({
          name: item?.name || item?.model,
          size: item?.size || 0,
          capabilities: item?.capabilities || []
        }))
        .filter((item) => item.name)
    : [];
  return {
    active: Boolean(result.ok),
    baseUrl: OLLAMA_BASE_URL,
    models: modelDetails.map((item) => item.name),
    modelDetails,
    modelCount: modelDetails.length,
    status: result.status,
    error: result.ok ? null : result.error || `HTTP ${result.status}`
  };
}

export async function detectQwenSmall() {
  const ollama = await probeOllama();
  const model = process.env.QWEN_SMALL_MODEL || process.env.ORNITH_DEFAULT_MODEL || DEFAULT_MODEL;
  const hasModel = ollama.models.includes(model);
  const enabled = process.env.QWEN_SMALL_ENABLE_LIVE !== "false";
  return {
    provider: "qwen_small",
    tier: 1,
    role: "lightweight Ollama fallback for bounded local tasks",
    installed: Boolean(ollama.active && hasModel),
    available: Boolean(enabled && ollama.active && hasModel),
    canRun: Boolean(enabled && ollama.active && hasModel),
    mode: ollama.active ? "ollama_api" : "unavailable",
    command: "ollama",
    commandPath: null,
    endpoint: { active: ollama.active, baseUrl: OLLAMA_BASE_URL, models: ollama.models, modelCount: ollama.modelCount, status: ollama.status, error: ollama.error },
    ollama,
    model,
    notes: enabled
      ? hasModel
        ? [`${model} is available as the lightweight local fallback.`]
        : [`${model} is not installed in Ollama.`]
      : ["qwen-small live execution disabled by QWEN_SMALL_ENABLE_LIVE=false."]
  };
}

export async function runQwenSmall(status, prompt) {
  try {
    if (!status?.canRun) {
      return { ok: false, provider: "qwen_small", output: "", error: "qwen-small is not available." };
    }
    const result = await fetchJson(
      `${OLLAMA_BASE_URL}/api/generate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: status.model,
          prompt: prompt.flat,
          stream: false,
          think: false,
          ...(prompt.outputFormat === "json" ? { format: "json" } : {}),
          options: {
          temperature: 0,
          num_ctx: Number(process.env.QWEN_SMALL_NUM_CTX || 2048),
          num_predict: Number(process.env.QWEN_SMALL_NUM_PREDICT || (prompt.taskType === "surface-spec" ? 2500 : prompt.taskType === "chat" ? 800 : 500))
        }
      })
      },
      Number(process.env.QWEN_SMALL_TIMEOUT_MS || 45000)
    );
    if (!result.ok) {
      return {
        provider: "qwen_small",
        ok: false,
        output: "",
        model: status.model,
        endpoint: OLLAMA_BASE_URL,
        error: result.error || result.text || `HTTP ${result.status}`
      };
    }
    return {
      provider: "qwen_small",
      ok: Boolean(result.data?.response),
      output: String(result.data?.response || "").trim(),
      rawOutput: String(result.data?.response || "").trim(),
      model: status.model,
      endpoint: OLLAMA_BASE_URL,
      error: result.data?.response ? null : "Ollama returned no response"
    };
  } catch (error) {
    return { ok: false, provider: "qwen_small", output: "", error: summarizeError(error) };
  }
}
