import { renderProviderTable } from "./ProviderPanel.js";
import { button, escapeHtml, statusDot } from "./shared.js";

function processRows(processes = []) {
  return processes.length
    ? processes.map((item) => `
      <div class="process-row">
        <span>${escapeHtml(item.pid)}</span>
        <strong>${escapeHtml(item.kind)}</strong>
        <small>${escapeHtml(item.command)}</small>
      </div>
    `).join("")
    : `<div class="empty">No MicroForge processes detected.</div>`;
}

export function renderHealthPanel(state) {
  const health = state.health || {};
  const processes = state.processes?.processes || health.processes?.processes || [];
  const secretOk = state.secretScan?.ok ?? health.secretScan?.ok;
  const cloud = state.cloud || health.cloud || {};
  const appLayer = state.appLayerHealth || {};
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Health</p>
          <h1>Provider and Process Health</h1>
        </div>
        <div class="action-row">
          ${button("Refresh", "refresh-health")}
          ${button("Stop helpers", "stop-helpers")}
        </div>
      </div>

      <div class="health-summary">
        <div class="summary-card"><p>${statusDot(Boolean(health.ok))} Core</p><strong>${health.ok ? "ready" : health.diagnostics === "unavailable" ? "Limited diagnostics" : "check"}</strong></div>
        <div class="summary-card"><p>${statusDot(Boolean(secretOk))} Secret scan</p><strong>${secretOk ? "clean" : "review"}</strong></div>
        <div class="summary-card"><p>${statusDot(cloud.completionAllowedByEnv === false, true)} Cloud</p><strong>${cloud.completionAllowedByEnv ? "enabled" : "blocked"}</strong></div>
        <div class="summary-card"><p>${statusDot(Boolean(appLayer.registryValid))} App layer</p><strong>${appLayer.registryValid ? `${appLayer.relationshipCount || 0} links` : "review"}</strong></div>
        <div class="summary-card"><p>${statusDot(true, true)} Resource policy</p><strong>8GB safe defaults</strong></div>
      </div>

      <details class="advanced">
        <summary>Advanced Diagnostics</summary>
        <div class="advanced-grid">
          ${renderProviderTable(state)}
          <div class="panel">
            <div class="panel-title">Processes</div>
            ${state.processes?.diagnosticState === "unavailable" ? "Process inspection unavailable" : processRows(processes)}
          </div>
          <div class="panel">
            <div class="panel-title">Application Layer</div>
            <div class="process-row"><span>${appLayer.registryValid ? "ok" : "check"}</span><strong>Registry</strong><small>${escapeHtml(`${appLayer.relationshipCount || 0} relationships, ${appLayer.driftCount || 0} drift items`)}</small></div>
            <div class="process-row"><span>${appLayer.brokenRelationshipCount || 0}</span><strong>Broken links</strong><small>${escapeHtml((appLayer.missingPaths || []).length ? `${appLayer.missingPaths.length} missing required paths` : "No missing required paths reported")}</small></div>
          </div>
        </div>
      </details>
    </section>
  `;
}
