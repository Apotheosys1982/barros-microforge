import { fetchJson, summarizeError } from "./types.js";

const OLLAMA_BASE_URL = "http://localhost:11434";
export const GEMMA4_BASE_MODEL = "gemma4:e2b-it-qat";
export const GEMMA4_WORKER_MODEL = "gemma4-surface-briefing:v1";
export const GEMMA4_CONTEXT_TARGET = 8192;
export const GEMMA4_DEFAULT_KEEP_ALIVE = "30m";
export const GEMMA4_MIN_OLLAMA_VERSION = "0.30.5";
export const GEMMA4_MIN_MTP_OLLAMA_VERSION = "0.31.0";

function envFlag(name, defaultValue) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(String(raw).toLowerCase());
}

function parseVersion(version) {
  return String(version || "")
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .filter((part) => Number.isFinite(part));
}

function versionAtLeast(version, minimum) {
  const current = parseVersion(version);
  const target = parseVersion(minimum);
  for (let index = 0; index < Math.max(current.length, target.length); index += 1) {
    const left = current[index] || 0;
    const right = target[index] || 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return true;
}

async function probeOllama() {
  const [tags, version] = await Promise.all([
    fetchJson(`${OLLAMA_BASE_URL}/api/tags`, {}, 2500),
    fetchJson(`${OLLAMA_BASE_URL}/api/version`, {}, 2500)
  ]);
  const modelDetails = Array.isArray(tags.data?.models)
    ? tags.data.models
        .map((item) => ({
          name: item?.name || item?.model,
          size: item?.size || 0,
          digest: item?.digest || null,
          family: item?.details?.family || null,
          families: item?.details?.families || [],
          parameterSize: item?.details?.parameter_size || null,
          quantization: item?.details?.quantization_level || null,
          capabilities: item?.capabilities || []
        }))
        .filter((item) => item.name)
    : [];
  return {
    active: Boolean(tags.ok),
    baseUrl: OLLAMA_BASE_URL,
    version: version.data?.version || null,
    versionStatus: version.status,
    models: modelDetails.map((item) => item.name),
    modelDetails,
    modelCount: modelDetails.length,
    status: tags.status,
    error: tags.ok ? null : tags.error || tags.text || `HTTP ${tags.status}`
  };
}

function chooseGemmaModel(ollama) {
  if (process.env.GEMMA4_SURFACE_MODEL) {
    return {
      model: process.env.GEMMA4_SURFACE_MODEL,
      reason: "GEMMA4_SURFACE_MODEL override"
    };
  }
  if (ollama.models.includes(GEMMA4_WORKER_MODEL)) {
    return {
      model: GEMMA4_WORKER_MODEL,
      reason: "hardened MicroForge Gemma 4 SurfaceSpec and Briefing worker"
    };
  }
  if (ollama.models.includes(GEMMA4_BASE_MODEL)) {
    return {
      model: GEMMA4_BASE_MODEL,
      reason: `${GEMMA4_WORKER_MODEL} is not built yet; base Gemma 4 tag is available`
    };
  }
  return {
    model: process.env.GEMMA4_SURFACE_MODEL || GEMMA4_WORKER_MODEL,
    reason: "selected Gemma 4 worker is not installed"
  };
}

function detailFor(ollama, model) {
  return ollama.modelDetails.find((item) => item.name === model) || null;
}

export async function detectGemma4Surface() {
  const ollama = await probeOllama();
  const modelSelection = chooseGemmaModel(ollama);
  const enabled = envFlag("GEMMA4_SURFACE_ENABLE_LIVE", false);
  const modelInstalled = ollama.models.includes(modelSelection.model);
  const baseInstalled = ollama.models.includes(GEMMA4_BASE_MODEL);
  const workerInstalled = ollama.models.includes(GEMMA4_WORKER_MODEL);
  const ollamaRuntimeCapable = versionAtLeast(ollama.version, GEMMA4_MIN_OLLAMA_VERSION);
  const ollamaMtpCapable = versionAtLeast(ollama.version, GEMMA4_MIN_MTP_OLLAMA_VERSION);
  const selectedDetail = detailFor(ollama, modelSelection.model);
  const baseDetail = detailFor(ollama, GEMMA4_BASE_MODEL);
  const modelText = [
    modelSelection.model,
    GEMMA4_BASE_MODEL,
    selectedDetail?.family,
    ...(selectedDetail?.families || []),
    selectedDetail?.parameterSize,
    selectedDetail?.quantization,
    baseDetail?.family,
    ...(baseDetail?.families || [])
  ].filter(Boolean).join(" ").toLowerCase();
  const modelLooksMtpCapable = modelText.includes("gemma4") && (modelText.includes("mlx") || modelText.includes("nvfp4"));
  const mtpExpected = Boolean(ollamaMtpCapable && modelLooksMtpCapable);

  return {
    provider: "gemma4_surface",
    tier: 1,
    role: "Gemma 4 SurfaceSpec and Briefing Worker",
    installed: Boolean(ollama.active && modelInstalled),
    available: Boolean(enabled && ollama.active && modelInstalled && ollamaRuntimeCapable),
    canRun: Boolean(enabled && ollama.active && modelInstalled && ollamaRuntimeCapable),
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
    model: modelSelection.model,
    modelSelection,
    modelDetail: selectedDetail,
    baseModel: GEMMA4_BASE_MODEL,
    workerModel: GEMMA4_WORKER_MODEL,
    baseInstalled,
    workerInstalled,
    modelfile: "models/gemma4-surface-briefing/Modelfile.v1",
    contextWindowTarget: GEMMA4_CONTEXT_TARGET,
    flashAttention: true,
    kvCache: "q8_0",
    numParallel: 1,
    keepAlive: process.env.GEMMA4_SURFACE_KEEP_ALIVE || GEMMA4_DEFAULT_KEEP_ALIVE,
    ollamaMtpCapable,
    ollamaRuntimeCapable,
    minimumOllamaVersion: GEMMA4_MIN_OLLAMA_VERSION,
    mtpMinimumOllamaVersion: GEMMA4_MIN_MTP_OLLAMA_VERSION,
    mtpExpected,
    safeModes: ["surface-spec", "chat", "learning-lab", "briefing-copy", "context-summary", "receipt-summary"],
    notes: !ollama.active
      ? ["Ollama API is not reachable on 127.0.0.1:11434."]
      : !enabled
        ? ["Gemma 4 live execution is disabled by GEMMA4_SURFACE_ENABLE_LIVE=false."]
        : !modelInstalled
          ? [
              `${modelSelection.model} is not installed in Ollama.`,
              `Pull ${GEMMA4_BASE_MODEL}, then run npm run gemma4:build.`
            ]
          : !ollamaRuntimeCapable
            ? [
                `Ollama ${ollama.version || "unknown"} does not satisfy Gemma 4 minimum ${GEMMA4_MIN_OLLAMA_VERSION}.`
              ]
          : [
              `Execution model: ${modelSelection.model} (${modelSelection.reason}).`,
              `Ollama version: ${ollama.version || "unknown"}; speculative path expected for selected tag: ${mtpExpected ? "yes" : "not assumed"}.`,
              `Runtime target: ${GEMMA4_CONTEXT_TARGET} context, Flash Attention, q8 KV cache, num_parallel=1, keep_alive=${process.env.GEMMA4_SURFACE_KEEP_ALIVE || GEMMA4_DEFAULT_KEEP_ALIVE}.`
            ]
  };
}

export async function runGemma4Surface(status, prompt) {
  try {
    if (!status?.canRun) {
      return {
        ok: false,
        provider: "gemma4_surface",
        output: "",
        model: status?.model || GEMMA4_WORKER_MODEL,
        endpoint: OLLAMA_BASE_URL,
        error: status?.notes?.[0] || "Gemma 4 SurfaceSpec and Briefing worker is not available."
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
          keep_alive: process.env.GEMMA4_SURFACE_KEEP_ALIVE || status.keepAlive || GEMMA4_DEFAULT_KEEP_ALIVE,
          ...(prompt.outputFormat === "json" ? { format: "json" } : {}),
          options: {
            temperature: Number(process.env.GEMMA4_SURFACE_TEMPERATURE || 0),
            num_ctx: Number(process.env.GEMMA4_SURFACE_NUM_CTX || status.contextWindowTarget || GEMMA4_CONTEXT_TARGET),
            num_predict: Number(process.env.GEMMA4_SURFACE_NUM_PREDICT || (prompt.taskType === "surface-spec" ? 3200 : prompt.taskType === "chat" ? 1400 : 1800))
          }
        })
      },
      Number(process.env.GEMMA4_SURFACE_TIMEOUT_MS || 360000)
    );
    if (!result.ok) {
      return {
        provider: "gemma4_surface",
        ok: false,
        output: "",
        model: status.model,
        endpoint: OLLAMA_BASE_URL,
        error: result.error || result.text || `HTTP ${result.status}`
      };
    }
    return {
      provider: "gemma4_surface",
      ok: Boolean(result.data?.response),
      output: String(result.data?.response || "").trim(),
      rawOutput: String(result.data?.response || "").trim(),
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
      error: result.data?.response ? null : "Ollama returned no response"
    };
  } catch (error) {
    return { ok: false, provider: "gemma4_surface", output: "", error: summarizeError(error) };
  }
}
