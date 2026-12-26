import { escapeHtml, statusDot } from "./shared.js";

const PROVIDER_LABELS = {
  apfel: "Apfel",
  factforge_qwen_v3_8k: "FactForge Qwen 8K",
  gemma4_surface: "Gemma 4",
  qwen_small: "Qwen small",
  ornith: "Ornith",
  openrouter: "OpenRouter",
  nvidia_nim: "NIM",
  mock: "Mock"
};

export function renderProviderRail(state) {
  const providers = state.providers?.providers || state.health?.providers || {};
  const apfel = providers.apfel;
  const factforge = providers.factforge_qwen_v3_8k;
  const cloudBlocked = state.cloud?.completionAllowedByEnv === false || state.health?.cloud?.completionAllowedByEnv === false;
  const gemma4Ready = providers.gemma4_surface?.canRun === true;
  const gemma4Warn = Boolean(providers.gemma4_surface?.installed || providers.gemma4_surface?.ollamaMtpCapable);
  const ornithReady = providers.ornith?.canRun === true;
  const ornithWarn = providers.ornith?.canRun !== true && Boolean(providers.ornith?.installed);
  return `
    <div class="provider-rail">
      <button class="rail-chip" data-nav="health">${statusDot(Boolean(apfel?.canRun))}<span>Apfel ${apfel?.canRun ? "ready" : "check"}</span></button>
      <button class="rail-chip" data-nav="health">${statusDot(Boolean(factforge?.canRun))}<span>FactForge ${factforge?.canRun ? "ready" : "check"}</span></button>
      <button class="rail-chip" data-nav="settings">${statusDot(gemma4Ready, gemma4Warn)}<span>Gemma ${gemma4Ready ? "ready" : "check"}</span></button>
      <button class="rail-chip" data-nav="settings">${statusDot(ornithReady, ornithWarn)}<span>Ornith ${ornithReady ? "ready" : "check"}</span></button>
      <button class="rail-chip" data-nav="settings">${statusDot(cloudBlocked, true)}<span>Cloud ${cloudBlocked ? "blocked" : "enabled"}</span></button>
      <button class="rail-chip bridge" data-nav="health">${statusDot(state.bridgeOk)}<span>Local Bridge</span></button>
    </div>
  `;
}

export function renderProviderTable(state) {
  const providers = state.providers?.providers || state.health?.providers || {};
  return `
    <div class="panel">
      <div class="panel-title">Providers</div>
      <div class="provider-table">
        ${Object.entries(providers).map(([key, provider]) => `
          <button class="provider-row" data-inspect-json="${escapeHtml(key)}">
            <span>${statusDot(Boolean(provider.canRun), Boolean(provider.installed))}${escapeHtml(PROVIDER_LABELS[key] || key)}</span>
            <span>${escapeHtml(provider.mode || "unknown")}</span>
            <span>${escapeHtml(provider.model || "not configured")}</span>
          </button>
        `).join("")}
      </div>
    </div>
  `;
}
