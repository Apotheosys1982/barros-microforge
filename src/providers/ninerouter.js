import { detectLocalGateway, runLocalGateway } from "./local-gateway.js";

export const NINEROUTER_BASE_URL = "http://127.0.0.1:20129/v1";
// Keep this picker limited to free models from the provider pools currently
// authorized in 9Router and verified through its local OpenAI-compatible API.
export const NINEROUTER_VERIFIED_MODELS = [
  // Kilo Code: connected in 9Router; free models only.
  "kc/kilo-auto/free",
  "kc/tencent/hy3:free",
  "kc/stepfun/step-3.7-flash:free",
  "kc/poolside/laguna-xs-2.1:free",
  "kc/cohere/north-mini-code:free",
  "kc/nvidia/nemotron-3-ultra-550b-a55b:free",
  "kc/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
  "kc/nvidia/nemotron-3-super-120b-a12b:free",
  "kc/openrouter/free",
  // MiMo Code Free: ready in 9Router.
  "mimo-free/mimo-auto",
  // OpenCode Free: all models currently exposed by the Ready provider pool.
  "oc/big-pickle",
  "oc/mimo-v2.5-free",
  "oc/deepseek-v4-flash-free",
  "oc/hy3-free",
  "oc/nemotron-3-ultra-free",
  "oc/north-mini-code-free"
];

export async function detectNineRouter() {
  const status = await detectLocalGateway({
    provider: "ninerouter",
    displayName: "9Router",
    role: "local OpenAI-compatible gateway with subscription, cheap, and free transit tiers",
    baseUrlEnv: "NINEROUTER_BASE_URL",
    apiKeyEnv: "NINEROUTER_API_KEY",
    modelEnv: "NINEROUTER_DEFAULT_MODEL",
    defaultBaseUrl: NINEROUTER_BASE_URL,
    preferredModels: NINEROUTER_VERIFIED_MODELS
  });
  if (!status.endpoint?.active || !String(status.endpoint.baseUrl || "").includes("127.0.0.1:20129")) return status;
  const configuredModel = String(process.env.NINEROUTER_DEFAULT_MODEL || "").trim();
  const selectedModel = NINEROUTER_VERIFIED_MODELS.includes(configuredModel)
    ? configuredModel
    : NINEROUTER_VERIFIED_MODELS[0];
  return {
    ...status,
    model: selectedModel,
    endpoint: {
      ...status.endpoint,
      models: [...NINEROUTER_VERIFIED_MODELS],
      modelCount: NINEROUTER_VERIFIED_MODELS.length
    }
  };
}

export async function runNineRouter(status, prompt) {
  return runLocalGateway(status, prompt, {
    apiKeyEnv: "NINEROUTER_API_KEY",
    provider: "ninerouter",
    defaultBaseUrl: NINEROUTER_BASE_URL
  });
}
