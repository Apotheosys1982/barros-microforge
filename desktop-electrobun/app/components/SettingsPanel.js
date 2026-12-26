import { escapeHtml, statusDot } from "./shared.js";

export function renderSettingsPanel(state) {
  const bridge = state.bridgeBase || "http://127.0.0.1:38731";
  const cloud = state.cloud || state.health?.cloud || {};
  const apfel = state.providers?.providers?.apfel || state.health?.providers?.apfel || {};
  const gemma4 = state.providers?.providers?.gemma4_surface || state.health?.providers?.gemma4_surface || {};
  const ornith = state.providers?.providers?.ornith || state.health?.providers?.ornith || {};
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Settings</p>
          <h1>Local Policy</h1>
        </div>
      </div>

      <div class="settings-grid">
        <div class="panel">
          <div class="panel-title">Bridge</div>
          <div class="kv"><span>URL</span><strong>${escapeHtml(bridge)}</strong></div>
          <div class="kv"><span>Bind</span><strong>127.0.0.1 only</strong></div>
          <div class="kv"><span>Project root</span><strong>${escapeHtml(state.projectRoot || "local-micro-worker-router")}</strong></div>
        </div>
        <div class="panel">
          <div class="panel-title">Provider Defaults</div>
          <div class="kv"><span>Apfel server</span><strong>optional :11435</strong></div>
          <div class="kv"><span>Ollama</span><strong>:11434</strong></div>
          <div class="kv"><span>Cloud completion</span><strong>${statusDot(cloud.completionAllowedByEnv === false, true)} ${cloud.completionAllowedByEnv ? "enabled" : "blocked"}</strong></div>
          <div class="kv"><span>Gemma 4</span><strong>${statusDot(gemma4.canRun === true, Boolean(gemma4.installed))} ${gemma4.canRun ? "explicit select" : gemma4.installed ? "blocked" : "missing"}</strong></div>
          <div class="kv"><span>Gemma runtime</span><strong>${statusDot(gemma4.canRun === true, Boolean(gemma4.installed))} ${gemma4.canRun ? "ready" : "not ready"}</strong></div>
          <div class="kv"><span>Ornith 9B</span><strong>${statusDot(ornith.canRun === true, true)} ${ornith.canRun ? "explicit select" : "unavailable"}</strong></div>
        </div>
        <div class="panel">
          <div class="panel-title">Resource Policy</div>
          <div class="policy-lines">
            <span>Prefer Apfel CLI for Apple provider.</span>
            <span>Keep Gemma 4 available only by deliberate model selection.</span>
            <span>Keep Ornith available only by deliberate model selection.</span>
            <span>Keep cloud completions explicit.</span>
            <span>Preserve receipts and artifacts as truth.</span>
          </div>
        </div>
        <div class="panel">
          <div class="panel-title">Apfel Foundation</div>
          <div class="kv"><span>Runtime</span><strong>Apple on-device FoundationModels</strong></div>
          <div class="kv"><span>Model</span><strong>${escapeHtml(apfel.model || "apple-foundationmodel")}</strong></div>
          <div class="kv"><span>Context target</span><strong>${escapeHtml(apfel.contextWindowTarget || 4096)} tokens</strong></div>
          <div class="policy-lines">
            <span>Best for chat, context compression, metadata, small JSON, and brief artifact summaries.</span>
            <span>Avoid long code generation, repo-wide reasoning, and huge context dumps.</span>
          </div>
        </div>
      </div>
    </section>
  `;
}
