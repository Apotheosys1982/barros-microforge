import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  commandExists,
  fetchJson,
  openAIChatCompletion,
  probeOpenAICompatible,
  runCliWithPrompt,
  summarizeError
} from "./types.js";

const DEFAULT_OPENAI_ENDPOINTS = [
  "http://localhost:11434/v1",
  "http://localhost:1234/v1",
  "http://localhost:8000/v1",
  "http://localhost:8080/v1"
];
const ORNITH_BASE_MODEL = "ornith:9b";
const ORNITH_WORKER_MODEL = "ornith-microforge:v2";
const ORNITH_CONTEXT_TARGET = 8192;
const ORNITH_DEFAULT_KEEP_ALIVE = "30m";

function envFlag(name, defaultValue) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return defaultValue;
  return ["1", "true", "yes", "on"].includes(String(raw).toLowerCase());
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function probeOllama() {
  const result = await fetchJson("http://localhost:11434/api/tags", {}, 1800);
  const modelDetails = Array.isArray(result.data?.models)
    ? result.data.models
        .map((item) => ({
          name: item?.name || item?.model,
          size: item?.size || 0,
          digest: item?.digest || null,
          family: item?.details?.family || null,
          parameterSize: item?.details?.parameter_size || null,
          capabilities: item?.capabilities || []
        }))
        .filter((item) => item.name)
    : [];
  const models = modelDetails.map((item) => item.name);
  return {
    active: Boolean(result.ok),
    baseUrl: "http://localhost:11434",
    models,
    modelDetails,
    modelCount: models.length,
    status: result.status,
    error: result.ok ? null : result.error || `HTTP ${result.status}`
  };
}

async function collectConfigHints() {
  const home = os.homedir();
  const candidates = [
    path.join(home, ".ollama", "models", "manifests", "registry.ollama.ai", "library", "ornith", "9b"),
    path.join(home, ".ollama", "models", "blobs", "sha256-af63361d2ac3ba2cb454f440842e345b926a50fe89cbdbe6a55160f32fc28e93")
  ];
  const hints = [];
  for (const candidate of candidates) {
    if (await pathExists(candidate)) hints.push(candidate);
  }
  return hints;
}

function chooseOllamaModel(ollama, activeEndpoint) {
  if (process.env.ORNITH_DEFAULT_MODEL) {
    return {
      model: process.env.ORNITH_DEFAULT_MODEL,
      reason: "ORNITH_DEFAULT_MODEL override"
    };
  }

  const hardenedModel = ollama.modelDetails.find((item) => item.name === ORNITH_WORKER_MODEL);
  if (hardenedModel) {
    return {
      model: hardenedModel.name,
      reason: "hardened MicroForge coding-worker model"
    };
  }

  const ornithModel = ollama.modelDetails.find((item) => item.name === ORNITH_BASE_MODEL);
  if (ornithModel) {
    return {
      model: ornithModel.name,
      reason: `${ORNITH_WORKER_MODEL} is not installed yet; using base ${ORNITH_BASE_MODEL} only when heavy execution is explicitly allowed`
    };
  }

  const explicitEndpointModel = process.env.ORNITH_BASE_URL
    ? activeEndpoint?.models?.find((item) => isHeavyOrnithModel(item)) || activeEndpoint?.models?.[0] || null
    : null;
  return {
    model: explicitEndpointModel,
    reason: explicitEndpointModel
      ? "explicit ORNITH_BASE_URL endpoint model"
      : "no Ornith model detected"
  };
}

function isHeavyOrnithModel(model) {
  const value = String(model || "");
  return value === ORNITH_BASE_MODEL || value === ORNITH_WORKER_MODEL || value.startsWith("ornith");
}

export async function detectOrnith() {
  const ornithPath = await commandExists("ornith");
  const ollamaPath = await commandExists("ollama");
  const endpointCandidates = process.env.ORNITH_BASE_URL
    ? [process.env.ORNITH_BASE_URL]
    : DEFAULT_OPENAI_ENDPOINTS;
  const endpointChecks = [];
  for (const baseUrl of endpointCandidates) {
    const probe = await probeOpenAICompatible({ baseUrl, timeoutMs: 1800 });
    endpointChecks.push(probe);
  }
  const activeEndpoint = endpointChecks.find((probe) => probe.active) || null;
  const ollama = await probeOllama();
  const configHints = await collectConfigHints();
  const modelSelection = chooseOllamaModel(ollama, activeEndpoint);
  const model = modelSelection.model;
  const liveEnabled = envFlag("ORNITH_ENABLE_LIVE", false);
  const heavyAllowed = envFlag("ORNITH_ALLOW_HEAVY", false);
  const heavyModelSelected = isHeavyOrnithModel(model);
  const heavyBlocked = heavyModelSelected && !heavyAllowed;
  const ornithModel = ollama.modelDetails.find((item) => item.name === ORNITH_BASE_MODEL) || null;
  const hardenedModel = ollama.modelDetails.find((item) => item.name === ORNITH_WORKER_MODEL) || null;
  const explicitEndpointConfigured = Boolean(process.env.ORNITH_BASE_URL);
  const runnableEndpoint = Boolean(explicitEndpointConfigured && activeEndpoint && model && (!heavyModelSelected || heavyAllowed));
  const runnableOllama = Boolean(ollama.active && model && (hardenedModel || ornithModel) && (!heavyModelSelected || heavyAllowed));
  const runnableCli = Boolean(ornithPath && model && (!heavyModelSelected || heavyAllowed));
  const mode = runnableOllama
    ? "ollama_api"
    : runnableEndpoint
    ? "openai_endpoint"
    : runnableCli
        ? "cli"
        : "unavailable";

  return {
    provider: "ornith",
    tier: 1,
    role: "local coding worker",
    installed: Boolean(ornithPath || ornithModel || hardenedModel || configHints.length || (explicitEndpointConfigured && activeEndpoint)),
    available: Boolean(liveEnabled && (runnableEndpoint || runnableOllama || runnableCli)),
    canRun: Boolean(liveEnabled && (runnableEndpoint || runnableOllama || runnableCli)),
    mode,
    command: ornithPath ? "ornith" : null,
    commandPath: ornithPath,
    ollamaCommandPath: ollamaPath,
    endpoint: activeEndpoint,
    endpointChecks,
    ollama,
    model,
    liveEnabled,
    heavyAllowed,
    heavyModelSelected,
    heavyBlocked,
    modelSelection,
    ornithModelInstalled: Boolean(ornithModel),
    ornithModel,
    hardenedModelInstalled: Boolean(hardenedModel),
    hardenedModel,
    baseModel: ORNITH_BASE_MODEL,
    modelfile: "models/ornith-microforge/Modelfile.v2",
    contextWindowTarget: ORNITH_CONTEXT_TARGET,
    flashAttention: true,
    kvCache: "q8_0",
    numParallel: 1,
    keepAlive: process.env.ORNITH_KEEP_ALIVE || ORNITH_DEFAULT_KEEP_ALIVE,
    safeModes: ["snippet-forge", "learning-lab", "chat-code", "validator", "test-fixture", "small-patch-plan"],
    configHints,
    notes: !liveEnabled
      ? [
          "Ornith live execution is disabled by environment override. Set ORNITH_ENABLE_LIVE=true to use it.",
          hardenedModel ? `${ORNITH_WORKER_MODEL} is installed as the hardened MicroForge coding worker.` : `${ORNITH_WORKER_MODEL} is not installed yet; run npm run ornith:build.`,
          ornithModel ? "ornith:9b is installed in the Ollama model store but will not be started automatically." : "ornith:9b was not found in the Ollama model list."
        ]
      : heavyBlocked
        ? [
            `${model} is a heavy local Ornith model and is blocked until ORNITH_ALLOW_HEAVY=1.`,
            "This keeps Ornith deliberate instead of always-warm.",
            "FactForge remains the warm default local context worker."
          ]
      : ollama.active && model
      ? [
          "Ollama API responded and at least one model is available.",
          `Execution model: ${model} (${modelSelection.reason}).`,
          `Runtime target: ${ORNITH_CONTEXT_TARGET} context, q8 KV where Ollama server supports it, keep_alive=${process.env.ORNITH_KEEP_ALIVE || ORNITH_DEFAULT_KEEP_ALIVE}.`,
          ornithModel ? "ornith:9b is installed in the Ollama model store." : "ornith:9b was not found in the Ollama model list."
        ]
      : activeEndpoint
        ? ["A local OpenAI-compatible endpoint responded."]
        : ornithPath
          ? ["Ornith CLI command found; router will wrap stdin/stdout with timeout."]
          : ["No runnable Ornith endpoint or CLI found."]
  };
}

async function runOllamaGenerate(status, prompt) {
  const result = await fetchJson(
    "http://localhost:11434/api/generate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: status.model,
        prompt: prompt.flat,
        stream: false,
        think: false,
        keep_alive: process.env.ORNITH_KEEP_ALIVE || status.keepAlive || ORNITH_DEFAULT_KEEP_ALIVE,
        ...(prompt.outputFormat === "json" ? { format: "json" } : {}),
        options: {
          temperature: 0,
          num_ctx: Number(process.env.ORNITH_NUM_CTX || status.contextWindowTarget || ORNITH_CONTEXT_TARGET),
          num_predict: Number(process.env.ORNITH_NUM_PREDICT || (prompt.taskType === "chat" ? 1200 : 700))
        }
      })
    },
    Number(process.env.ORNITH_TIMEOUT_MS || (isHeavyOrnithModel(status.model) ? 240000 : 60000))
  );
  if (!result.ok) {
    return {
      provider: "ornith",
      ok: false,
      output: "",
      model: status.model,
      endpoint: status.ollama?.baseUrl,
      error: result.error || result.text || `HTTP ${result.status}`
    };
  }
  return {
    provider: "ornith",
    ok: Boolean(result.data?.response),
    output: String(result.data?.response || "").trim(),
    model: status.model,
    endpoint: status.ollama?.baseUrl,
    error: result.data?.response ? null : "Ollama returned no response"
  };
}

export async function runOrnith(status, prompt) {
  try {
    if (status?.heavyBlocked) {
      return {
        ok: false,
        provider: "ornith",
        output: "",
        model: status.model,
        endpoint: status.ollama?.baseUrl,
        error: `${status.model} is blocked until ORNITH_ALLOW_HEAVY=1.`
      };
    }

    if (status?.ollama?.active && status.model) {
      return await runOllamaGenerate(status, prompt);
    }

    if (status?.endpoint?.active) {
      if (!status.model) {
        return { ok: false, provider: "ornith", output: "", error: "Ornith endpoint active but no model was detected or configured." };
      }
      return {
        provider: "ornith",
        ...(await openAIChatCompletion({
          baseUrl: status.endpoint.baseUrl,
          model: status.model,
          messages: prompt.messages,
          timeoutMs: 45000
        }))
      };
    }

    if (status?.commandPath) {
      const cliResult = await runCliWithPrompt({
        command: status.commandPath,
        args: [],
        prompt: prompt.flat,
        timeoutMs: 30000
      });
      return {
        provider: "ornith",
        ok: cliResult.ok,
        output: cliResult.output,
        model: "ornith-cli",
        endpoint: status.commandPath,
        error: cliResult.error
      };
    }

    return { ok: false, provider: "ornith", output: "", error: "Ornith is not available." };
  } catch (error) {
    return { ok: false, provider: "ornith", output: "", error: summarizeError(error) };
  }
}
