import { fetchJson, summarizeError } from "./types.js";

const OLLAMA_BASE_URL = "http://localhost:11434";
export const DEEPSEEK_BASE_MODEL = "deepseek-r1:1.5b";
export const DEEPSEEK_WORKER_MODEL = "deepseek-microforge:v1";
export const DEEPSEEK_CONTEXT_TARGET = 8192;
export const DEEPSEEK_DEFAULT_KEEP_ALIVE = "30m";

function cleanDeepSeekOutput(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*<think>[\s\S]*$/i, "")
    .trim();
}

async function probeOllama() {
  const [tags, version] = await Promise.all([
    fetchJson(`${OLLAMA_BASE_URL}/api/tags`, {}, 2500),
    fetchJson(`${OLLAMA_BASE_URL}/api/version`, {}, 2500)
  ]);
  const modelDetails = Array.isArray(tags.data?.models)
    ? tags.data.models.map((item) => ({
        name: item?.name || item?.model,
        size: item?.size || 0,
        digest: item?.digest || null,
        family: item?.details?.family || null,
        parameterSize: item?.details?.parameter_size || null,
        quantization: item?.details?.quantization_level || null,
        capabilities: item?.capabilities || []
      })).filter((item) => item.name)
    : [];
  return {
    active: Boolean(tags.ok),
    baseUrl: OLLAMA_BASE_URL,
    version: version.data?.version || null,
    models: modelDetails.map((item) => item.name),
    modelDetails,
    modelCount: modelDetails.length,
    status: tags.status,
    error: tags.ok ? null : tags.error || tags.text || `HTTP ${tags.status}`
  };
}

export async function detectDeepSeek() {
  const ollama = await probeOllama();
  const model = process.env.DEEPSEEK_MODEL || DEEPSEEK_WORKER_MODEL;
  const workerInstalled = ollama.models.includes(DEEPSEEK_WORKER_MODEL);
  const baseInstalled = ollama.models.includes(DEEPSEEK_BASE_MODEL);
  const enabled = process.env.DEEPSEEK_ENABLE_LIVE !== "false";
  const modelInstalled = ollama.models.includes(model);
  return {
    provider: "deepseek",
    tier: 1,
    role: "Deliberate local DeepSeek reasoning worker",
    installed: Boolean(ollama.active && modelInstalled),
    available: Boolean(enabled && ollama.active && modelInstalled),
    canRun: Boolean(enabled && ollama.active && modelInstalled),
    mode: ollama.active ? "ollama_api" : "unavailable",
    command: "ollama",
    commandPath: null,
    endpoint: {
      active: ollama.active,
      baseUrl: OLLAMA_BASE_URL,
      models: ollama.models,
      modelCount: ollama.modelCount,
      status: ollama.status,
      error: ollama.error
    },
    ollama,
    model,
    baseModel: DEEPSEEK_BASE_MODEL,
    workerModel: DEEPSEEK_WORKER_MODEL,
    baseInstalled,
    workerInstalled,
    modelfile: "models/deepseek-microforge/Modelfile.v1",
    contextWindowTarget: DEEPSEEK_CONTEXT_TARGET,
    flashAttention: true,
    kvCache: "q8_0",
    numParallel: 1,
    keepAlive: process.env.DEEPSEEK_KEEP_ALIVE || DEEPSEEK_DEFAULT_KEEP_ALIVE,
    safeModes: ["chat", "surface-spec", "learning-lab", "context-cache", "receipt-summary", "small-snippet"],
    notes: !ollama.active
      ? ["Ollama API is not reachable on 127.0.0.1:11434."]
      : !enabled
        ? ["DeepSeek live execution is disabled by DEEPSEEK_ENABLE_LIVE=false."]
        : !modelInstalled
          ? [
              `${model} is not installed in Ollama.`,
              `Pull ${DEEPSEEK_BASE_MODEL}, then run npm run deepseek:build.`
            ]
          : [
              `Execution model: ${model}.`,
              `Base model installed: ${baseInstalled ? "yes" : "no"}; hardened worker installed: ${workerInstalled ? "yes" : "no"}.`,
              `Runtime target: ${DEEPSEEK_CONTEXT_TARGET} context, Flash Attention, q8 KV cache, num_parallel=1, keep_alive=${process.env.DEEPSEEK_KEEP_ALIVE || DEEPSEEK_DEFAULT_KEEP_ALIVE}.`,
              "DeepSeek is deliberate-selection only and excluded from automatic fallback."
            ]
  };
}

export async function runDeepSeek(status, prompt) {
  try {
    if (!status?.canRun) {
      return {
        ok: false,
        provider: "deepseek",
        output: "",
        model: status?.model || DEEPSEEK_WORKER_MODEL,
        endpoint: OLLAMA_BASE_URL,
        error: status?.notes?.[0] || "DeepSeek MicroForge worker is not available."
      };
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
          keep_alive: process.env.DEEPSEEK_KEEP_ALIVE || status.keepAlive || DEEPSEEK_DEFAULT_KEEP_ALIVE,
          ...(prompt.outputFormat === "json" ? { format: "json" } : {}),
          options: {
            temperature: Number(process.env.DEEPSEEK_TEMPERATURE || 0.2),
            num_ctx: Number(process.env.DEEPSEEK_NUM_CTX || status.contextWindowTarget || DEEPSEEK_CONTEXT_TARGET),
            num_predict: Number(process.env.DEEPSEEK_NUM_PREDICT || (prompt.taskType === "surface-spec" ? 3200 : prompt.taskType === "chat" ? 1600 : 1200))
          }
        })
      },
      Number(process.env.DEEPSEEK_TIMEOUT_MS || 240000)
    );
    if (!result.ok) {
      return {
        provider: "deepseek",
        ok: false,
        output: "",
        model: status.model,
        endpoint: OLLAMA_BASE_URL,
        error: result.error || result.text || `HTTP ${result.status}`
      };
    }
    const output = cleanDeepSeekOutput(result.data?.response);
    return {
      provider: "deepseek",
      ok: Boolean(output),
      output,
      rawOutput: output,
      model: status.model,
      endpoint: OLLAMA_BASE_URL,
      metrics: {
        totalDuration: result.data?.total_duration || null,
        loadDuration: result.data?.load_duration || null,
        promptEvalCount: result.data?.prompt_eval_count || null,
        promptEvalDuration: result.data?.prompt_eval_duration || null,
        evalCount: result.data?.eval_count || null,
        evalDuration: result.data?.eval_duration || null
      },
      error: output ? null : "DeepSeek returned no final answer after removing internal reasoning tags"
    };
  } catch (error) {
    return { ok: false, provider: "deepseek", output: "", error: summarizeError(error) };
  }
}
