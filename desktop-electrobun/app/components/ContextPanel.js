import { button, compactPath, escapeHtml, statusDot } from "./shared.js";

function renderCards(cards = []) {
  return cards.length
    ? cards.map((card) => `
      <button class="context-card" data-context-card="${escapeHtml(card.card_id)}">
        <strong>${escapeHtml(card.title || card.card_id)}</strong>
        <span>${escapeHtml(card.mode || "system")} · ${escapeHtml(card.validation_status || "skipped")}</span>
        <small>${escapeHtml(compactPath(card.artifact_path || card.receipt_path || ""))}</small>
      </button>
    `).join("")
    : `<div class="empty">No context cards found.</div>`;
}

export function renderContextPanel(state) {
  const cards = state.contextSearch?.cards || state.contextRecent?.cards || [];
  const health = state.contextHealth || state.health?.context;
  return `
    <section class="page mode-page">
      <div class="page-header">
        <div>
          <p class="section-kicker">Shared Context Cache</p>
          <h1>Context Cache</h1>
        </div>
        <div class="contract-pill">${escapeHtml(health?.cardCount ?? 0)} cards</div>
      </div>

      <div class="split-page">
        <div class="panel stack">
          <form class="search-row" data-form="context-search">
            <input name="query" placeholder="Search context" value="${escapeHtml(state.contextQuery || "")}">
            ${button("Search", "search-context", "primary")}
          </form>
          <div class="action-row">
            ${button("Recent", "refresh-context")}
            ${button("Compact", "compact-context")}
            ${button("Prune", "prune-context")}
            ${button("Rebuild", "rebuild-context")}
          </div>
          <div class="context-grid">${renderCards(cards)}</div>
        </div>

        <div class="panel">
          <div class="panel-title">Health</div>
          <div class="metric-row"><span>${statusDot(health?.unsafeCardCount === 0)}</span><strong>${escapeHtml(health?.safeCardCount ?? 0)}</strong><span>safe cards</span></div>
          <div class="metric-row"><span>${statusDot((health?.missingArtifacts?.length || 0) === 0)}</span><strong>${escapeHtml(health?.missingArtifacts?.length ?? 0)}</strong><span>missing artifacts</span></div>
          <div class="metric-row"><span>${statusDot((health?.missingReceipts?.length || 0) === 0)}</span><strong>${escapeHtml(health?.missingReceipts?.length ?? 0)}</strong><span>missing receipts</span></div>
          <div class="metric-row"><span>${statusDot(!health?.embeddingsRequired)}</span><strong>${health?.embeddingsRequired ? "required" : "optional"}</strong><span>embeddings</span></div>
        </div>
      </div>
    </section>
  `;
}
