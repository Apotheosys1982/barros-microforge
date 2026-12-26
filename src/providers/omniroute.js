import { detectLocalGateway, runLocalGateway } from "./local-gateway.js";

export const OMNIROUTE_BASE_URL = "http://127.0.0.1:20128/v1";

export async function detectOmniRoute() {
  return detectLocalGateway({
    provider: "omniroute",
    displayName: "OmniRoute",
    role: "local OpenAI-compatible gateway with free, paid, and subscription transit options",
    baseUrlEnv: "OMNIROUTE_BASE_URL",
    apiKeyEnv: "OMNIROUTE_API_KEY",
    modelEnv: "OMNIROUTE_DEFAULT_MODEL",
    defaultBaseUrl: OMNIROUTE_BASE_URL,
    preferredModels: ["auto/best-free", "auto", "auto/fast", "auto/coding"]
  });
}

export async function runOmniRoute(status, prompt) {
  return runLocalGateway(status, prompt, {
    apiKeyEnv: "OMNIROUTE_API_KEY",
    provider: "omniroute",
    defaultBaseUrl: OMNIROUTE_BASE_URL
  });
}
