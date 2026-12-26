import { button, compactPath, escapeHtml, statusDot } from "./shared.js";

export function renderDashboard(state) {
  const latest = state.latestReceipt?.receipt;
  const alerts = state.alerts || [];
  const recent = state.receipts?.receipts || [];
  return `
    <section class="page dashboard-page">
      <div class="hero-row">
        <div>
          <p class="eyebrow">${statusDot(state.bridgeOk)} System Ready</p>
          <h1>MicroForge</h1>
          <p class="subtle">Local operator shell for SurfaceSpec, chat, learning, snippets, context, receipts, and health.</p>
        </div>
        <div class="health-pill">${escapeHtml(state.contextHealth?.cardCount ?? state.health?.context?.cardCount ?? 0)} context cards</div>
      </div>

      <div class="dashboard-grid">
        <article class="primary-card">
          <div>
            <p class="section-kicker">Primary action</p>
            <h2>Open MicroForge Chat</h2>
            <p>Send natural language requests to chat, SurfaceSpec, Learning Lab, or snippets from one command surface.</p>
          </div>
          <div class="action-row">
            ${button("Open Chat", "go-chat", "primary")}
            ${button("Create SurfaceSpec", "go-surface")}
            ${button("Open Last Workflow", "open-latest-receipt")}
          </div>
        </article>

        <article class="summary-card">
          <p class="section-kicker">Critical alerts</p>
          ${alerts.length ? alerts.map((alert) => `<div class="alert warn">${escapeHtml(alert)}</div>`).join("") : `<div class="alert ok">${statusDot(true)} No critical alerts</div>`}
        </article>

        <article class="summary-card wide">
          <p class="section-kicker">Recent runs</p>
          <div class="activity-list">
            ${recent.slice(0, 4).map((receipt) => `
              <button class="activity-row" data-open-receipt="${escapeHtml(receipt.path)}">
                <span>${escapeHtml(receipt.name)}</span>
                <time>${escapeHtml(receipt.modifiedAt || "")}</time>
              </button>
            `).join("") || `<div class="empty">No receipts yet.</div>`}
          </div>
        </article>

        <article class="summary-card">
          <p class="section-kicker">Last artifact</p>
          <button class="artifact-link" data-open-artifact="${escapeHtml(state.latestSurface?.outputPath || "")}">
            ${escapeHtml(compactPath(state.latestSurface?.outputPath))}
          </button>
          <div class="mini-status">${statusDot(state.latestSurface?.validationStatus === "passed")} ${escapeHtml(state.latestSurface?.validationStatus || "no surface yet")}</div>
        </article>

        <article class="summary-card quick-links">
          <p class="section-kicker">Quick links</p>
          ${button("Chat Console", "go-chat")}
          ${button("Receipts", "go-receipts")}
          ${button("Health", "go-health")}
        </article>
      </div>

      ${latest ? `<div class="footer-note">Latest receipt: <button class="link-button" data-open-receipt="${escapeHtml(latest.path)}">${escapeHtml(compactPath(latest.path))}</button></div>` : ""}
    </section>
  `;
}
