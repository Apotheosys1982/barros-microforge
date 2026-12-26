import { openAIChatCompletion, probeOpenAICompatible, sanitizeText, summarizeError } from "./types.js";

function preferredModel(models, candidates = []) {
  return candidates.find((candidate) => models.includes(candidate)) || models[0] || null;
}

function isLoopbackUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return ["127.0.0.1", "localhost", "::1"].includes(hostname);
  } catch {
    return false;
  }
}

export async function detectLocalGateway({
  provider,
  displayName,
  role,
  baseUrlEnv,
  apiKeyEnv,
  modelEnv,
  defaultBaseUrl,
  preferredModels = [],
  timeoutMs = 2500
}) {
  const baseUrl = process.env[baseUrlEnv] || defaultBaseUrl;
  const apiKey = process.env[apiKeyEnv] || "";
  if (!isLoopbackUrl(baseUrl)) {
    return {
      provider,
      tier: 4,
      role,
      gateway: true,
      cloudTransit: true,
      installed: false,
      available: false,
      canRun: false,
      mode: "blocked_non_loopback",
      endpoint: { active: false, baseUrl, models: [], modelCount: 0, status: null, error: "Gateway endpoint must use localhost or 127.0.0.1." },
      apiKeyPresent: Boolean(apiKey),
      model: null,
      completionRequiresExplicitSelection: true,
      upstreamCostStatus: "not_verifiable_by_microforge",
      notes: [`${displayName} endpoint rejected because it is not loopback-only.`]
    };
  }
  const endpoint = await probeOpenAICompatible({ baseUrl, apiKey, timeoutMs });
  const configuredModel = sanitizeText(process.env[modelEnv] || "").trim();
  const model = configuredModel || preferredModel(endpoint.models, preferredModels);
  const active = Boolean(endpoint.active);
  const apiKeyPresent = Boolean(apiKey);

  return {
    provider,
    tier: 4,
    role,
    gateway: true,
    cloudTransit: true,
    installed: Boolean(active || apiKeyPresent),
    available: Boolean(active && model),
    canRun: Boolean(active && model),
    mode: active ? "local_openai_gateway" : "unavailable",
    endpoint: { ...endpoint, baseUrl },
    apiKeyPresent,
    model,
    completionRequiresExplicitSelection: true,
    upstreamCostStatus: "not_verifiable_by_microforge",
    notes: active
      ? [
          configuredModel ? `${displayName} model selected from ${modelEnv}.` : `${displayName} model selected from the gateway catalog.`,
          "The gateway may route to free, paid, or subscription upstreams; MicroForge does not infer cost from endpoint availability.",
          "Automatic fallback is disabled; select this gateway explicitly to run a completion."
        ]
      : [
          `${displayName} was not reachable at ${baseUrl}.`,
          `Start the local gateway and ensure ${modelEnv} is set when the gateway does not expose a usable default model.`
        ]
  };
}

export async function runLocalGateway(status, prompt, { apiKeyEnv, provider, defaultBaseUrl }) {
  try {
    const apiKey = process.env[apiKeyEnv] || "";
    if (!status?.model) {
      return { ok: false, provider, output: "", error: `No model is available from ${provider}. Set the provider model environment variable or connect a gateway model.` };
    }
    return {
      provider,
      ...(await openAIChatCompletion({
        baseUrl: status.endpoint?.baseUrl || defaultBaseUrl,
        apiKey,
        model: status.model,
        messages: prompt.messages,
        timeoutMs: 60000,
        maxTokens: prompt.taskType === "surface-spec" ? 2500 : 1200
      }))
    };
  } catch (error) {
    return { ok: false, provider, output: "", error: summarizeError(error) };
  }
}
