import { hasSecret, openAIChatCompletion, probeOpenAICompatible, summarizeError } from "./types.js";

const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

function chooseModel(endpoint) {
  if (process.env.NVIDIA_NIM_DEFAULT_MODEL) return process.env.NVIDIA_NIM_DEFAULT_MODEL;
  const models = endpoint?.models || [];
  const preferred = [
    "meta/llama-3.1-8b-instruct",
    "meta/llama-3.1-70b-instruct",
    "mistralai/mixtral-8x7b-instruct-v0.1",
    "01-ai/yi-large"
  ];
  return preferred.find((model) => models.includes(model)) || models[0] || null;
}

export async function detectNvidiaNim() {
  const apiKeyPresent = hasSecret("NVIDIA_NIM_API_KEY");
  const baseUrl = process.env.NVIDIA_NIM_BASE_URL || DEFAULT_BASE_URL;
  const endpoint = apiKeyPresent
    ? await probeOpenAICompatible({ baseUrl, apiKey: process.env.NVIDIA_NIM_API_KEY, timeoutMs: 3500 })
    : { active: false, baseUrl, models: [], modelCount: 0, status: null, error: "NVIDIA_NIM_API_KEY not present" };
  const model = chooseModel(endpoint);

  return {
    provider: "nvidia_nim",
    tier: 3,
    role: "cloud or hosted escalation provider",
    installed: apiKeyPresent,
    available: Boolean(apiKeyPresent && model),
    canRun: Boolean(apiKeyPresent && model),
    mode: apiKeyPresent ? "openai_endpoint" : "unavailable",
    endpoint,
    apiKeyPresent,
    model,
    notes: apiKeyPresent
      ? model
        ? [
            process.env.NVIDIA_NIM_DEFAULT_MODEL
              ? "API key and default model are configured."
              : "API key is configured; default model auto-selected from the endpoint model list."
          ]
        : ["API key is configured, but no NVIDIA NIM model was detected. Set NVIDIA_NIM_DEFAULT_MODEL before task execution."]
      : ["NVIDIA_NIM_API_KEY not present; optional cloud provider unavailable."]
  };
}

export async function runNvidiaNim(status, prompt) {
  try {
    if (!process.env.NVIDIA_NIM_API_KEY) {
      return { ok: false, provider: "nvidia_nim", output: "", error: "NVIDIA_NIM_API_KEY is not configured." };
    }
    if (!status?.model) {
      return { ok: false, provider: "nvidia_nim", output: "", error: "NVIDIA_NIM_DEFAULT_MODEL is not configured." };
    }
    return {
      provider: "nvidia_nim",
      ...(await openAIChatCompletion({
        baseUrl: status.endpoint?.baseUrl || process.env.NVIDIA_NIM_BASE_URL || DEFAULT_BASE_URL,
        apiKey: process.env.NVIDIA_NIM_API_KEY,
        model: status.model,
        messages: prompt.messages,
        timeoutMs: 60000
      }))
    };
  } catch (error) {
    return { ok: false, provider: "nvidia_nim", output: "", error: summarizeError(error) };
  }
}
