import {
  compactPath,
  escapeHtml,
  renderComposerRouteOptions,
  resolveComposerRoute,
  statusDot
} from "./shared.js";

const MODES = [
  ["chat", "Chat"],
  ["surface", "SurfaceSpec"],
  ["learning", "Learning Lab"],
  ["snippet", "Snippet Forge"]
];

function modeLabel(mode) {
  return MODES.find(([id]) => id === mode)?.[1] || "Chat";
}

function cardList(cards = []) {
  return cards.length
    ? cards.slice(0, 5).map((card) => `
      <button class="context-mini-card" data-context-card="${escapeHtml(card.card_id)}">
        <strong>${escapeHtml(card.title || card.card_id)}</strong>
        <span>${escapeHtml(card.mode || "")}</span>
      </button>
    `).join("")
    : `<div class="empty small">No retrieved context.</div>`;
}

function termsList(terms = []) {
  return terms.length
    ? terms.slice(0, 12).map((term) => `<span class="tag">${escapeHtml(term)}</span>`).join("")
    : `<span class="muted">none</span>`;
}

function clockParts() {
  const now = new Date();
  const hour = now.getHours();
  const period = hour >= 12 ? "PM" : "AM";
  const display = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "");
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const date = now.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
  return { display, period, greeting, date };
}

function responseText(message) {
  const content = message.content || "";
  if (message.streaming && !content) {
    return `<span class="typing-indicator"><span></span><span></span><span></span></span>`;
  }
  if (!content) return "No response content.";
  return `${escapeHtml(content)}${message.streaming ? `<span class="stream-caret"></span>` : ""}`;
}

function renderUserMessage(message) {
  return `
    <article class="message-row user" data-message-id="${escapeHtml(message.id || "")}">
      <div class="message-bubble">
        <div class="message-meta">
          <span>${escapeHtml(modeLabel(message.mode))}</span>
          <time>${escapeHtml(message.time || "")}</time>
        </div>
        <div class="message-text">${escapeHtml(message.content)}</div>
      </div>
    </article>
  `;
}

function renderAssistantMessage(message) {
  const result = message.result || {};
  const social = result.socialEngine || null;
  const ok = message.ok !== false && result.ok !== false;
  const status = message.streaming ? "responding" : (message.status || result.validationStatus || (ok ? "complete" : "failed"));
  return `
    <article class="message-row assistant" data-message-id="${escapeHtml(message.id || "")}">
      <div class="assistant-avatar">MF</div>
      <div class="message-bubble ${message.streaming ? "streaming" : ""}">
        <div class="message-meta">
          <span>${statusDot(!message.streaming && ok, message.streaming)} ${escapeHtml(status)}</span>
          <span>${escapeHtml(social?.label || modeLabel(message.mode))}</span>
          ${social ? `<span>${escapeHtml(social.approvalStatus || "approval required")}</span>` : ""}
          ${social?.selectedConcept ? `<span>${escapeHtml(social.selectedConcept)}</span>` : ""}
          ${result.applicationLayerGrounding?.used ? `<span>registry grounded</span>` : ""}
          ${result.sharedContextSkipReason ? `<span>context skipped</span>` : ""}
        </div>
        <div class="assistant-response ${message.mode === "snippet" ? "code-like" : ""}" data-assistant-response="${escapeHtml(message.id || "")}">${responseText(message)}</div>
        ${(result.outputPath || result.receiptPath) ? `
          <div class="message-actions">
            ${result.outputPath ? `<button class="link-button" data-open-artifact="${escapeHtml(result.outputPath)}">Open output</button>` : ""}
            ${result.receiptPath ? `<button class="link-button" data-open-receipt="${escapeHtml(result.receiptPath)}">Open receipt</button>` : ""}
          </div>
        ` : ""}
      </div>
    </article>
  `;
}

function renderTranscript(state) {
  const messages = state.universalMessages || [];
  if (!messages.length) {
    const clock = clockParts();
    return `
      <div class="chat-empty-state">
        <div class="clock-block">
          <span class="clock-time">${escapeHtml(clock.display)}</span>
          <span class="clock-period">${escapeHtml(clock.period)}</span>
        </div>
        <div class="greeting">${escapeHtml(clock.greeting)}</div>
        <div class="clock-date">${escapeHtml(clock.date)}</div>
      </div>
    `;
  }
  return messages.map((message) => message.role === "user" ? renderUserMessage(message) : renderAssistantMessage(message)).join("");
}

function latestAssistant(state) {
  return [...(state.universalMessages || [])].reverse().find((message) => message.role === "assistant");
}

function renderRunDetails(state) {
  const message = latestAssistant(state);
  const result = message?.result || state.chatResult || null;
  const chatFidelity = result?.chatFidelity;
  const style = result?.chatStyleFidelity;
  const status = message?.streaming ? "responding" : (message?.status || result?.validationStatus || "complete");
  return `
    <aside class="command-side-panel">
      <div class="panel-title">Run Details</div>
      ${message ? `
        <div class="detail-stack">
          <div class="kv"><span>Mode</span><strong>${escapeHtml(modeLabel(message.mode))}</strong></div>
          <div class="kv"><span>Status</span><strong>${escapeHtml(status)}</strong></div>
          ${result?.provider ? `<div class="kv"><span>Provider</span><strong>${escapeHtml(result.provider)}</strong></div>` : ""}
          ${result?.applicationLayerGrounding?.used ? `<div class="kv"><span>Authority</span><strong>application layer</strong></div>` : ""}
          ${result?.sharedContextSkipReason ? `<div class="kv"><span>Context</span><strong>skipped</strong></div>` : ""}
          ${result?.outputPath ? `<div class="path-row"><span>Output</span><button class="link-button" data-open-artifact="${escapeHtml(result.outputPath)}">${escapeHtml(compactPath(result.outputPath))}</button></div>` : ""}
          ${result?.receiptPath ? `<div class="path-row"><span>Receipt</span><button class="link-button" data-open-receipt="${escapeHtml(result.receiptPath)}">${escapeHtml(compactPath(result.receiptPath))}</button></div>` : ""}
        </div>
        ${result?.applicationLayerGrounding?.used ? `
          <div class="sub-panel">
            <p class="section-kicker">Application Layer</p>
            <div>${statusDot(true)} ${escapeHtml(`${result.applicationLayerGrounding.objectCount || 0} registry objects`)}</div>
          </div>
        ` : ""}
        ${result?.retrievedContextCards ? `
          <div class="sub-panel">
            <p class="section-kicker">Retrieved Context</p>
            ${cardList(result.retrievedContextCards)}
          </div>
        ` : ""}
        ${result?.mustMentionTerms ? `
          <div class="sub-panel">
            <p class="section-kicker">Must Preserve</p>
            <div class="tag-wrap">${termsList(result.mustMentionTerms)}</div>
          </div>
        ` : ""}
        ${(chatFidelity || style) ? `
          <div class="sub-panel">
            <p class="section-kicker">Fidelity</p>
            ${chatFidelity ? `<div>${statusDot(["passed", "repaired"].includes(chatFidelity.finalFidelityStatus))} ${escapeHtml(chatFidelity.finalFidelityStatus || "not applied")}</div>` : ""}
            ${style ? `<div>${statusDot(["passed", "repaired"].includes(style.finalStyleStatus), true)} ${escapeHtml(style.finalStyleStatus || "style not applied")}</div>` : ""}
          </div>
        ` : ""}
      ` : `<div class="empty small">No run yet.</div>`}
    </aside>
  `;
}

function renderModeChips(activeMode) {
  return MODES.map(([id, label]) => `
    <button type="button" class="mode-chip ${activeMode === id ? "active" : ""}" data-composer-mode="${id}">
      ${escapeHtml(label)}
    </button>
  `).join("");
}

function modelSelectWidth(route) {
  const label = route.label || route.model || route.provider || "";
  return Math.min(Math.max(Math.round(label.length * 7 + 34), 116), 250);
}

function renderComposer(state, mode, provider, model, useContext, draft) {
  const route = resolveComposerRoute(state, provider, model);
  const routeWidth = modelSelectWidth(route);
  return `
    <form class="universal-composer" data-form="universal-chat">
      <input type="hidden" name="mode" value="${escapeHtml(mode)}">
      <input type="hidden" name="provider" value="${escapeHtml(route.provider)}">
      <input type="hidden" name="model" value="${escapeHtml(route.model)}">
      <div class="composer-box">
        <textarea
          name="message"
          rows="2"
          data-composer-input
          autofocus
          placeholder="Ask MicroForge..."
        >${escapeHtml(draft)}</textarea>
        <div class="composer-footer">
          <div class="mode-chip-row">${renderModeChips(mode)}</div>
          <div class="composer-meta-row">
            <label class="model-route-field">
              <span>${state.evaluation ? 'Inference off · route' : 'Model'}</span>
              <select name="modelRoute" class="model-route-select" style="--route-width: ${routeWidth}px" data-composer-control="modelRoute" aria-label="Model">
                ${renderComposerRouteOptions(state, route.provider, route.model)}
              </select>
            </label>
            <div class="composer-status-cluster">
              <label class="composer-toggle">
                <input type="checkbox" name="useContext" data-composer-control="useContext" ${useContext ? "checked" : ""}>
                <span>Context</span>
              </label>
              <span class="composer-meter">${statusDot(true)} 0 / 1M</span>
            </div>
          </div>
        </div>
        <button type="button" class="icon-send-button composer-send" data-action="run-universal-chat" ${state.busy ? "disabled" : ""} aria-label="Send">
          ${state.busy ? "..." : "↑"}
        </button>
      </div>
    </form>
  `;
}

export function renderChatPanel(state) {
  const mode = state.universalMode || "chat";
  const provider = state.universalProvider || "factforge_qwen_v3_8k";
  const model = state.universalModel || "";
  const route = resolveComposerRoute(state, provider, model);
  const useContext = state.universalUseContext !== false;
  const draft = state.universalDraft || "";
  const hasMessages = Boolean((state.universalMessages || []).length);
  return `
    <section class="universal-chat-page ${hasMessages ? "has-messages" : "is-empty"}">
      <div class="chat-status-strip" aria-label="System status">
        <span>${statusDot(state.bridgeOk)} Bridge</span>
        <span>${escapeHtml(route.label || route.model || route.provider)}</span>
        <span>${escapeHtml(modeLabel(mode))}</span>
      </div>
      <section class="conversation-panel electrobun-webkit-app-region-no-drag">
        <div class="transcript" data-transcript>
          ${renderTranscript(state)}
        </div>
        ${renderComposer(state, mode, provider, model, useContext, draft)}
      </section>
    </section>
  `;
}
