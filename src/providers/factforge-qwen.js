import { fetchJson, summarizeError } from "./types.js";

const OLLAMA_BASE_URL = "http://localhost:11434";
const FACTFORGE_VARIANTS = {
  factforge_qwen_v3: {
    defaultModel: "factforge-qwen:v3",
    envPrefix: "FACTFORGE_QWEN",
    role: "local context analyst, SurfaceSpec drafter, receipt interpreter, and artifact explainer",
    modelfile: "models/factforge-qwen/Modelfile.v3",
    contextWindowTarget: 4096,
    flashAttention: false,
    kvCache: "default",
    numParallel: null,
    unavailableMessage: "FactForge Qwen v3 is not available.",
    availableMessage: "is available as the hardened FactForge Qwen local worker"
  },
  factforge_qwen_v3_8k: {
    defaultModel: "factforge-qwen:v3-8k",
    envPrefix: "FACTFORGE_QWEN_8K",
    role: "FactForge Qwen 8K local context worker optimized for more context cards and richer local answers",
    modelfile: "models/factforge-qwen/Modelfile.v3-8k",
    contextWindowTarget: 8192,
    flashAttention: true,
    kvCache: "q8_0",
    numParallel: 1,
    unavailableMessage: "FactForge Qwen v3-8k is not available.",
    availableMessage: "is available as the 8K FlashAttention/q8 KV FactForge Qwen local worker"
  }
};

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

async function detectFactForgeVariant(provider) {
  const config = FACTFORGE_VARIANTS[provider];
  const ollama = await probeOllama();
  const model = process.env[`${config.envPrefix}_MODEL`] || config.defaultModel;
  const hasModel = ollama.models.includes(model);
  const enabled = process.env[`${config.envPrefix}_ENABLE_LIVE`] !== "false";
  return {
    provider,
    tier: 1,
    role: config.role,
    installed: Boolean(ollama.active && hasModel),
    available: Boolean(enabled && ollama.active && hasModel),
    canRun: Boolean(enabled && ollama.active && hasModel),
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
    baseModel: "qwen2.5:1.5b",
    modelfile: config.modelfile,
    contextWindowTarget: config.contextWindowTarget,
    flashAttention: config.flashAttention,
    kvCache: config.kvCache,
    numParallel: config.numParallel,
    safeModes: ["chat", "surface-spec", "learning-lab", "context-cache", "receipt-summary", "small-snippet"],
    notes: enabled
      ? hasModel
        ? [`${model} ${config.availableMessage}.`]
        : [`${model} is not installed in Ollama.`]
      : [`FactForge Qwen live execution disabled by ${config.envPrefix}_ENABLE_LIVE=false.`]
  };
}

export async function detectFactForgeQwen() {
  return detectFactForgeVariant("factforge_qwen_v3");
}

export async function detectFactForgeQwen8K() {
  return detectFactForgeVariant("factforge_qwen_v3_8k");
}

async function runFactForgeVariant(provider, status, prompt) {
  const config = FACTFORGE_VARIANTS[provider];
  try {
    if (!status?.canRun) {
      return { ok: false, provider, output: "", error: config.unavailableMessage };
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
            num_ctx: Number(process.env[`${config.envPrefix}_NUM_CTX`] || config.contextWindowTarget),
            num_predict: Number(process.env[`${config.envPrefix}_NUM_PREDICT`] || prompt.numPredict || (prompt.taskType === "surface-spec" ? 2500 : prompt.taskType === "chat" ? 700 : 650))
          }
        })
      },
      Number(process.env[`${config.envPrefix}_TIMEOUT_MS`] || 90000)
    );
    if (!result.ok) {
      return {
        provider,
        ok: false,
        output: "",
        model: status.model,
        endpoint: OLLAMA_BASE_URL,
        error: result.error || result.text || `HTTP ${result.status}`
      };
    }
    return {
      provider,
      ok: Boolean(result.data?.response),
      output: String(result.data?.response || "").trim(),
      rawOutput: String(result.data?.response || "").trim(),
      model: status.model,
      endpoint: OLLAMA_BASE_URL,
      error: result.data?.response ? null : "Ollama returned no response"
    };
  } catch (error) {
    return { ok: false, provider, output: "", error: summarizeError(error) };
  }
}

export async function runFactForgeQwen(status, prompt) {
  return runFactForgeVariant("factforge_qwen_v3", status, prompt);
}

export async function runFactForgeQwen8K(status, prompt) {
  return runFactForgeVariant("factforge_qwen_v3_8k", status, prompt);
}
