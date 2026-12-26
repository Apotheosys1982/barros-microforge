import { hasSecret, openAIChatCompletion, probeOpenAICompatible, summarizeError } from "./types.js";

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_FREE_MODEL = "openai/gpt-oss-20b:free";

function chooseModel(endpoint) {
  if (process.env.OPENROUTER_DEFAULT_MODEL) return process.env.OPENROUTER_DEFAULT_MODEL;
  const models = endpoint?.models || [];
  const preferredFree = [
    DEFAULT_FREE_MODEL,
    "openai/gpt-oss-120b:free",
    "qwen/qwen3-coder:free",
    "meta-llama/llama-3.3-70b-instruct:free",
    "qwen/qwen3-next-80b-a3b-instruct:free",
    "openai/gpt-oss-20b:free",
    "google/gemma-4-31b-it:free",
    "cohere/north-mini-code:free",
    "meta-llama/llama-3.2-3b-instruct:free"
  ];
  return preferredFree.find((model) => models.includes(model)) ||
    models.find((model) => String(model).endsWith(":free")) ||
    models.find((model) => !String(model).startsWith("~")) ||
    models[0] ||
    null;
}

export async function detectOpenRouter() {
  const apiKeyPresent = hasSecret("OPENROUTER_API_KEY");
  const baseUrl = process.env.OPENROUTER_BASE_URL || DEFAULT_BASE_URL;
  const endpoint = apiKeyPresent
    ? await probeOpenAICompatible({ baseUrl, apiKey: process.env.OPENROUTER_API_KEY, timeoutMs: 3500 })
    : { active: false, baseUrl, models: [], modelCount: 0, status: null, error: "OPENROUTER_API_KEY not present" };
  const model = chooseModel(endpoint);

  return {
    provider: "openrouter",
    tier: 2,
    role: "cloud escalation provider",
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
            process.env.OPENROUTER_DEFAULT_MODEL
              ? "API key and default model are configured."
              : "API key is configured; free model auto-selected from the endpoint model list."
          ]
        : ["API key is configured, but no OpenRouter model was detected. Set OPENROUTER_DEFAULT_MODEL before task execution."]
      : ["OPENROUTER_API_KEY not present; optional cloud provider unavailable."]
  };
}

export async function runOpenRouter(status, prompt) {
  try {
    if (!process.env.OPENROUTER_API_KEY) {
      return { ok: false, provider: "openrouter", output: "", error: "OPENROUTER_API_KEY is not configured." };
    }
    if (!status?.model) {
      return { ok: false, provider: "openrouter", output: "", error: "OPENROUTER_DEFAULT_MODEL is not configured." };
    }
    return {
      provider: "openrouter",
      ...(await openAIChatCompletion({
        baseUrl: status.endpoint?.baseUrl || process.env.OPENROUTER_BASE_URL || DEFAULT_BASE_URL,
        apiKey: process.env.OPENROUTER_API_KEY,
        model: status.model,
        messages: prompt.messages,
        timeoutMs: 60000,
        extraHeaders: {
          "HTTP-Referer": "http://localhost/local-micro-worker-router",
          "X-Title": "Local Micro Worker Router"
        }
      }))
    };
  } catch (error) {
    return { ok: false, provider: "openrouter", output: "", error: summarizeError(error) };
  }
}
