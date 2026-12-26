import { renderChatPanel } from "./components/ChatPanel.js";
import { renderContextPanel } from "./components/ContextPanel.js";
import { renderDashboard } from "./components/ModeLauncher.js";
import { renderHealthPanel } from "./components/HealthPanel.js";
import { renderLearningLabPanel } from "./components/LearningLabPanel.js";
import { renderProviderRail } from "./components/ProviderPanel.js";
import { renderReceiptsPage, renderReceiptViewer } from "./components/ReceiptViewer.js";
import { renderArtifactPreview } from "./components/ArtifactPreview.js";
import { renderSettingsPanel } from "./components/SettingsPanel.js";
import { renderSnippetForgePanel } from "./components/SnippetForgePanel.js";
import { renderSurfaceSpecPanel } from "./components/SurfaceSpecPanel.js";
import {
  clearTerminal,
  closeSession,
  createSession,
  detachTerminalView,
  mountTerminalView,
  renderTerminalPanel,
  restartSession
} from "./components/TerminalPanel.js";
import { compactPath, escapeHtml, parseComposerRouteValue, pretty, statusDot } from "./components/shared.js";

const params = new URL(window.location.href).searchParams;
const bridgeBase = location.origin;

const state = {
  view: "chat",
  bridgeBase,
  bridgeOk: false,
  busy: false,
  toast: "",
  alerts: [],
  inspectorOpen: false,
  inspectorMode: "artifact",
  projectRoot: "",
  health: null,
  appLayerHealth: null,
  providers: null,
  processes: null,
  contextRecent: null,
  contextSearch: null,
  contextHealth: null,
  receipts: null,
  latestReceipt: null,
  latestSurface: null,
  surfaceResult: null,
  chatResult: null,
  learningResult: null,
  snippetResult: null,
  universalMode: "chat",
  universalProvider: "factforge_qwen_v3_8k",
  universalModel: "",
  universalUseContext: true,
  universalDraft: "",
  universalMessages: [],
  focusComposer: true,
  selectedArtifact: null,
  selectedReceipt: null,
  selectedJson: null,
  cloud: null,
  secretScan: null
};

let transcriptScrollFrame = null;
let clockTimer = null;

import { applications, interact, evaluation } from "./components/Applications.js";
const NAV = [
  ["chat", "Current chat", "chat"],
  ["surface", "SurfaceSpec", "apps"],
  ["learning", "Learning Lab", "skills"],
  ["snippets", "Snippet Forge", "snippet"],
  ["applications","Applications","station"],
  ["terminal", "Terminal", "terminal"],
  ["context", "Context Cache", "context"],
  ["receipts", "Receipts", "receipt"],
  ["site", "Site", "site"],
  ["health", "Health", "history"]
];

function setBusy(value, renderOptions = {}) {
  state.busy = value;
  render(renderOptions);
}

function setToast(message) {
  state.toast = message || "";
  render();
  if (message) setTimeout(() => {
    if (state.toast === message) {
      state.toast = "";
      render();
    }
  }, 2600);
}

function closeInspector() {
  state.inspectorOpen = false;
  state.focusComposer = state.view === "chat";
  render({ focusComposer: state.view === "chat" });
}

async function api(endpoint, options = {}) {
  const response = await fetch(`${state.bridgeBase}${endpoint}`, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const json = await response.json().catch(() => ({ ok: false, error: "Invalid bridge response" }));
  if (!response.ok || json.ok === false) {
    throw new Error(json.error || `Bridge request failed: ${endpoint}`);
  }
  return json;
}

async function safeLoad(label, fn) {
  try {
    return await fn();
  } catch (error) {
    state.alerts = [...new Set([...(state.alerts || []), `${label}: ${error.message}`])].slice(0, 4);
    return null;
  }
}

function transcriptShouldStick() {
  const transcript = document.querySelector("[data-transcript]");
  if (!transcript) return true;
  return transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 120;
}

function scrollTranscriptToBottom() {
  const transcript = document.querySelector("[data-transcript]");
  if (!transcript) return;
  transcript.scrollTop = transcript.scrollHeight;
}

function scheduleTranscriptBottom() {
  if (transcriptScrollFrame) return;
  transcriptScrollFrame = requestAnimationFrame(() => {
    transcriptScrollFrame = null;
    scrollTranscriptToBottom();
  });
}

function updateUniversalMessage(id, patch) {
  const message = state.universalMessages.find((item) => item.id === id);
  if (!message) return null;
  Object.assign(message, patch);
  return message;
}

function chunkText(text) {
  const value = String(text || "");
  const chunkSize = value.length > 5000 ? 180 : value.length > 1800 ? 96 : 48;
  const chunks = [];
  for (let index = 0; index < value.length; index += chunkSize) {
    chunks.push(value.slice(index, index + chunkSize));
  }
  return chunks.length ? chunks : [""];
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function editableTarget(target) {
  if (!(target instanceof HTMLElement)) return null;
  const editable = target.closest("textarea, input, [contenteditable='true']");
  if (!editable || !(editable instanceof HTMLElement)) return null;
  if (editable instanceof HTMLInputElement) {
    const type = (editable.type || "text").toLowerCase();
    if (!["email", "password", "search", "tel", "text", "url", ""].includes(type)) return null;
    if (editable.disabled || editable.readOnly) return null;
  }
  if (editable instanceof HTMLTextAreaElement && (editable.disabled || editable.readOnly)) return null;
  return editable;
}

function dispatchEditableInput(element, data = "") {
  element.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    inputType: "insertFromPaste",
    data
  }));
}

function insertTextIntoEditable(element, text) {
  if (!text) return false;
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
    const start = element.selectionStart ?? element.value.length;
    const end = element.selectionEnd ?? start;
    element.setRangeText(text, start, end, "end");
    dispatchEditableInput(element, text);
    return true;
  }
  if (element.isContentEditable) {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    selection.deleteFromDocument();
    selection.getRangeAt(0).insertNode(document.createTextNode(text));
    selection.collapseToEnd();
    element.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: "insertFromPaste",
      data: text
    }));
    return true;
  }
  return false;
}

function editableValue(element) {
  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return element.value;
  return element.textContent || "";
}

async function pasteIntoFocusedEditable(target) {
  const editable = editableTarget(target);
  if (!editable || !navigator.clipboard?.readText) return false;
  const before = editableValue(editable);
  await wait(60);
  if (editableValue(editable) !== before) return true;
  try {
    const text = await navigator.clipboard.readText();
    return insertTextIntoEditable(editable, text);
  } catch (error) {
    state.alerts = [...new Set([...(state.alerts || []), `Paste failed: ${error.message}`])].slice(0, 4);
    setToast("Paste failed");
    return false;
  }
}

function streamingResponseHtml(content, streaming = true) {
  const text = String(content || "");
  if (streaming && !text) return `<span class="typing-indicator"><span></span><span></span><span></span></span>`;
  if (!text) return "No response content.";
  return `${escapeHtml(text)}${streaming ? `<span class="stream-caret"></span>` : ""}`;
}

function updateAssistantResponseNode(id, content, streaming = true) {
  const response = document.querySelector(`[data-assistant-response="${id}"]`);
  if (!response) return false;
  response.innerHTML = streamingResponseHtml(content, streaming);
  return true;
}

async function revealAssistantMessage(id, text, finalPatch = {}) {
  updateUniversalMessage(id, {
    ...finalPatch,
    content: "",
    streaming: true,
    status: "responding"
  });
  render({ forceTranscriptBottom: true });

  let keepPinned = true;
  for (const chunk of chunkText(text)) {
    const message = state.universalMessages.find((item) => item.id === id);
    if (!message) return;
    const shouldStick = keepPinned && transcriptShouldStick();
    if (!shouldStick) keepPinned = false;
    message.content = `${message.content || ""}${chunk}`;
    if (!updateAssistantResponseNode(id, message.content, true)) {
      render({ forceTranscriptBottom: shouldStick });
    } else if (shouldStick) {
      scheduleTranscriptBottom();
    }
    await wait(4);
  }

  updateUniversalMessage(id, {
    ...finalPatch,
    content: text,
    streaming: false
  });
  render({ forceTranscriptBottom: keepPinned });
}

async function refreshHealth() {
  const [health, appLayerHealth, providers, processes, cloud, secrets] = await Promise.all([
    safeLoad("health", () => api("/api/health")),
    safeLoad("application layer", () => api("/api/application-layer/health")),
    safeLoad("providers", () => api("/api/providers")),
    safeLoad("processes", () => api("/api/processes")),
    safeLoad("cloud", () => api("/api/safety/cloud")),
    safeLoad("secret scan", () => api("/api/safety/secrets"))
  ]);
  if (health) {
    state.health = health;
    state.projectRoot = health.context?.cachePath?.split("/context/cache.jsonl")[0] || state.projectRoot;
    state.bridgeOk = true;
  }
  if (appLayerHealth) state.appLayerHealth = appLayerHealth;
  if (providers) state.providers = providers;
  if (processes) state.processes = processes;
  if (cloud) state.cloud = cloud;
  if (secrets) state.secretScan = secrets;
}

async function refreshContext() {
  const [recent, health] = await Promise.all([
    safeLoad("context recent", () => api("/api/context/recent?limit=12")),
    safeLoad("context health", () => api("/api/context/health"))
  ]);
  if (recent) state.contextRecent = recent;
  if (health) state.contextHealth = health;
}

async function refreshReceipts() {
  const [receipts, latest] = await Promise.all([
    safeLoad("receipts", () => api("/api/receipts/list?limit=40")),
    safeLoad("latest receipt", () => api("/api/receipts/latest"))
  ]);
  if (receipts) state.receipts = receipts;
  if (latest) state.latestReceipt = latest;
}

async function refreshSurface() {
  const latest = await safeLoad("surface latest", () => api("/api/surface/latest"));
  if (latest) state.latestSurface = latest;
}

async function refreshAll() {
  state.alerts = [];
  await Promise.all([refreshHealth(), refreshContext(), refreshReceipts(), refreshSurface()]);
  state.bridgeOk = Boolean(state.health);
  render();
}

function formData(name) {
  const form = document.querySelector(`[data-form="${name}"]`);
  if (!form) return {};
  const data = new FormData(form);
  const values = Object.fromEntries(data.entries());
  for (const element of form.querySelectorAll("input[type='checkbox']")) {
    values[element.name] = element.checked;
  }
  return values;
}

async function openArtifact(filePath) {
  if (!filePath) return;
  setBusy(true);
  try {
    state.selectedArtifact = await api(`/api/artifact?path=${encodeURIComponent(filePath)}`);
    state.inspectorMode = "artifact";
    state.inspectorOpen = true;
    setToast("Artifact loaded");
  } finally {
    setBusy(false);
  }
}

async function openReceipt(filePath) {
  if (!filePath) return;
  setBusy(true);
  try {
    state.selectedReceipt = await api(`/api/artifact?path=${encodeURIComponent(filePath)}`);
    state.inspectorMode = "receipt";
    state.inspectorOpen = true;
    setToast("Receipt loaded");
  } finally {
    setBusy(false);
  }
}

function setInspectorJson(title, value) {
  state.selectedJson = { title, value };
  state.inspectorMode = "json";
  state.inspectorOpen = true;
  render();
}

async function runSurface() {
  const values = formData("surface");
  setBusy(true);
  try {
    state.surfaceResult = await api("/api/surface/run", {
      method: "POST",
      body: values
    });
    await Promise.all([refreshReceipts(), refreshContext(), refreshSurface()]);
    if (state.surfaceResult.outputPath) await openArtifact(state.surfaceResult.outputPath);
  } finally {
    setBusy(false);
  }
}

async function runChat() {
  const values = formData("chat");
  setBusy(true);
  try {
    state.chatResult = await api("/api/chat/run", {
      method: "POST",
      body: values
    });
    await Promise.all([refreshReceipts(), refreshContext()]);
    state.inspectorOpen = false;
  } finally {
    setBusy(false);
  }
}

async function runLearning() {
  const values = formData("learning");
  setBusy(true);
  try {
    state.learningResult = await api("/api/learning/run", {
      method: "POST",
      body: values
    });
    await Promise.all([refreshReceipts(), refreshContext()]);
    if (state.learningResult.outputPath) await openArtifact(state.learningResult.outputPath);
  } finally {
    setBusy(false);
  }
}

async function runSnippet() {
  const values = formData("snippet");
  setBusy(true);
  try {
    state.snippetResult = await api("/api/snippet/run", {
      method: "POST",
      body: values
    });
    await refreshReceipts();
    if (state.snippetResult.outputPath) await openArtifact(state.snippetResult.outputPath);
  } finally {
    setBusy(false);
  }
}

function defaultContextForMode(mode) {
  return mode === "chat" || mode === "learning";
}

function setUniversalMode(mode) {
  state.universalMode = ["chat", "surface", "learning", "snippet"].includes(mode) ? mode : "chat";
  state.universalUseContext = defaultContextForMode(state.universalMode);
  state.focusComposer = true;
  render({ focusComposer: true });
}

function universalEndpoint(mode) {
  if (mode === "surface") return "/api/surface/run";
  if (mode === "learning") return "/api/learning/run";
  if (mode === "snippet") return "/api/snippet/run";
  return "/api/chat/run";
}

function universalBody(mode, values, prompt) {
  const base = {
    provider: values.provider || state.universalProvider || "factforge_qwen_v3_8k",
    model: values.model || state.universalModel || undefined,
    useContext: values.useContext === true || values.useContext === "on" || values.useContext === "true",
    fallbackPolicy: "local_only"
  };
  if (mode === "surface") return { ...base, instruction: prompt };
  if (mode === "learning") return { ...base, topic: prompt, instruction: prompt };
  if (mode === "snippet") return { ...base, instruction: prompt };
  return { ...base, message: prompt };
}

async function loadArtifactQuiet(filePath) {
  if (!filePath) return null;
  try {
    return await api(`/api/artifact?path=${encodeURIComponent(filePath)}`);
  } catch {
    return null;
  }
}

function firstList(values, key) {
  const list = Array.isArray(values?.[key]) ? values[key] : [];
  return list.map((item) => item?.label || item?.name || item?.storage_key || item).filter(Boolean);
}

function summarizeSurfaceResult(result, artifact) {
  const spec = artifact?.parsedJson || null;
  const fields = firstList(spec, "fields");
  const sections = firstList(spec, "sections");
  const actions = firstList(spec, "actions");
  return [
    `${result.validationStatus || (result.ok ? "passed" : "failed")} SurfaceSpec${result.repairStatus ? ` (${result.repairStatus})` : ""}.`,
    spec?.title ? `Title: ${spec.title}` : null,
    spec?.surface_type ? `Surface type: ${spec.surface_type}` : null,
    fields.length ? `Fields: ${fields.join(", ")}` : null,
    sections.length ? `Sections: ${sections.join(", ")}` : null,
    actions.length ? `Actions: ${actions.join(", ")}` : null,
    result.outputPath ? `Output: ${result.outputPath}` : null
  ].filter(Boolean).join("\n");
}

function summarizeUniversalResult(mode, result, artifact) {
  if (mode === "surface") return summarizeSurfaceResult(result, artifact);
  if (artifact?.content) return artifact.content;
  return JSON.stringify(result, null, 2);
}

function applyUniversalResult(mode, result) {
  if (mode === "surface") state.surfaceResult = result;
  else if (mode === "learning") state.learningResult = result;
  else if (mode === "snippet") state.snippetResult = result;
  else state.chatResult = result;
}

async function runUniversalChat() {
  const values = formData("universal-chat");
  const mode = values.mode || state.universalMode || "chat";
  const prompt = String(values.message || state.universalDraft || "").trim();
  if (!prompt) {
    setToast("Write a request first");
    return;
  }

  state.universalMode = mode;
  state.universalProvider = values.provider || state.universalProvider;
  state.universalModel = values.model || state.universalModel || "";
  state.universalUseContext = values.useContext === true || values.useContext === "on" || values.useContext === "true";
  state.universalDraft = "";
  if (mode === "chat") state.inspectorOpen = false;
  const now = Date.now();
  const assistantId = `assistant-${now}`;
  state.universalMessages.push({
    id: `user-${now}`,
    role: "user",
    mode,
    content: prompt,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }, {
    id: assistantId,
    role: "assistant",
    mode,
    ok: true,
    streaming: true,
    status: "responding",
    content: "",
    result: { ok: true, status: "responding" }
  });
  render({ forceTranscriptBottom: true });

  const responseStartedAt = Date.now();
  setBusy(true, { forceTranscriptBottom: true });
  try {
    const result = await api(universalEndpoint(mode), {
      method: "POST",
      body: universalBody(mode, values, prompt)
    });
    await wait(Math.max(0, 550 - (Date.now() - responseStartedAt)));
    applyUniversalResult(mode, result);
    const artifact = await loadArtifactQuiet(result.outputPath);
    if (artifact) state.selectedArtifact = artifact;
    const finalPatch = {
      ok: result.ok !== false,
      status: result.validationStatus || result.status || (result.ok === false ? "failed" : "complete"),
      result,
      artifact
    };
    await revealAssistantMessage(assistantId, summarizeUniversalResult(mode, result, artifact), finalPatch);
    state.busy = false;
    state.focusComposer = true;
    render({ forceTranscriptBottom: true, focusComposer: true });
    await Promise.all([refreshReceipts(), refreshContext(), mode === "surface" ? refreshSurface() : Promise.resolve()]);
  } catch (error) {
    updateUniversalMessage(assistantId, {
      ok: false,
      streaming: false,
      status: "failed",
      content: error.message,
      result: { ok: false, error: error.message }
    });
    state.alerts = [...new Set([...(state.alerts || []), error.message])].slice(0, 4);
    render({ forceTranscriptBottom: true });
  } finally {
    state.focusComposer = true;
    setBusy(false, { forceTranscriptBottom: true, focusComposer: true });
  }
}

async function searchContext() {
  const values = formData("context-search");
  state.contextQuery = values.query || "";
  setBusy(true);
  try {
    state.contextSearch = await api(`/api/context/search?q=${encodeURIComponent(state.contextQuery)}&limit=20`);
  } finally {
    setBusy(false);
  }
}

async function contextAction(endpoint, label) {
  setBusy(true);
  try {
    const result = await api(endpoint, { method: "POST", body: {} });
    setInspectorJson(label, result);
    await refreshContext();
  } finally {
    setBusy(false);
  }
}

async function exportSurface() {
  const outputPath = state.surfaceResult?.outputPath || state.latestSurface?.outputPath;
  if (!outputPath) return;
  setBusy(true);
  try {
    const result = await api("/api/surface/export", {
      method: "POST",
      body: { path: outputPath }
    });
    setInspectorJson("Surface export", result);
    await refreshReceipts();
  } finally {
    setBusy(false);
  }
}

async function openMicroForgeSite() {
  const result = await api("/api/site/open", { method: "POST" });
  setToast(result.url ? "Site opened" : "Opened");
}

function navIcon(name) {
  const icons = {
    chat: `<path d="M5 6.5h14v9H9l-4 3v-12Z"/><path d="M8.5 10.5h7M8.5 13h4"/>`,
    receipt: `<path d="M7 3.5h8l3 3V20l-2-1-2 1-2-1-2 1-2-1-2 1V3.5Z"/><path d="M14.5 3.5v4h4M9 10h6M9 13h6M9 16h4"/>`,
    skills: `<path d="m13 2.5-8 11h6l-1 8 8-11h-6l1-8Z"/>`,
    apps: `<path d="M4 5h16v13H4z"/><path d="M4 9h16M8 5v4"/>`,
    snippet: `<path d="m9 8-4 4 4 4M15 8l4 4-4 4M13 6l-2 12"/>`,
    station: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
    terminal: `<path d="M4 5h16v14H4z"/><path d="m8 10 3 2-3 2M13 15h4"/>`,
    context: `<path d="M12 3v5M12 16v5M4.2 7.5l4.4 2.5M15.4 14l4.4 2.5M19.8 7.5 15.4 10M8.6 14l-4.4 2.5"/><circle cx="12" cy="12" r="4"/>`,
    site: `<path d="M7 17 17 7M10 7h7v7"/><path d="M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>`,
    history: `<path d="M4 12a8 8 0 1 0 2.35-5.65"/><path d="M4 5v5h5M12 7v5l3 2"/>`,
    settings: `<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.56V21a2 2 0 0 1-4 0v-.04A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1H3a2 2 0 0 1 0-4h.04A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.56V3a2 2 0 0 1 4 0v.04A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 0 1 0 4h-.04A1.7 1.7 0 0 0 19.4 15Z"/>`,
    panel: `<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 5v14"/><path d="m15 9-3 3 3 3"/>`
  };
  return `<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.chat}</svg>`;
}

function sessionTitle(receipt) {
  const name = String(receipt?.name || "");
  if (/chat/i.test(name)) return "Chat run";
  if (/surface/i.test(name)) return "SurfaceSpec run";
  if (/learning/i.test(name)) return "Learning Lab run";
  if (/snippet/i.test(name)) return "Snippet run";
  if (/health|bridge|desktop|electrobun/i.test(name)) return "System check";
  return name
    .replace(/\.(md|json|txt)$/i, "")
    .replace(/\d{4}-\d{2}-\d{2}T[\d-]+Z?/g, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 32) || "New Chat";
}

function renderSidebar() {
  const recent = (state.receipts?.receipts || []).slice(0, 4);
  return `
    <aside class="sidebar electrobun-webkit-app-region-no-drag">
      <div class="sidebar-head">
        <span class="brand-glyph">MicroForge</span>
        <button class="sidebar-toggle" data-action="toggle-inspector" aria-label="Toggle side panel">${navIcon("panel")}</button>
      </div>
      <nav class="primary-nav">
        ${NAV.map(([id, label, icon]) => `
          <button class="${state.view === id ? "active" : ""}" data-nav="${id}">
            ${navIcon(icon)}
            <span>${escapeHtml(label)}</span>
          </button>
        `).join("")}
      </nav>
      <section class="sidebar-sessions">
        <div class="sidebar-section-label">Recent Runs</div>
        <div class="session-list">
          ${recent.length ? recent.map((receipt) => `
            <button class="session-item" data-open-receipt="${escapeHtml(receipt.path)}">
              ${escapeHtml(sessionTitle(receipt))}
            </button>
          `).join("") : `
            <span class="session-item">No recent receipts</span>
          `}
        </div>
      </section>
      <button class="settings-nav ${state.view === "settings" ? "active" : ""}" data-nav="settings">
        ${navIcon("settings")}
        <span>Settings</span>
      </button>
    </aside>
  `;
}

function renderView() {
  if (state.view === "applications") return applications();
  if (state.view === "surface") return renderSurfaceSpecPanel(state);
  if (state.view === "chat") return renderChatPanel({...state,evaluation});
  if (state.view === "learning") return renderLearningLabPanel(state);
  if (state.view === "snippets") return renderSnippetForgePanel(state);
  if (state.view === "terminal") return renderTerminalPanel(state);
  if (state.view === "context") return renderContextPanel(state);
  if (state.view === "receipts") return renderReceiptsPage(state);
  if (state.view === "health") return renderHealthPanel(state);
  if (state.view === "settings") return renderSettingsPanel(state);
  return renderDashboard(state);
}

function renderInspectorContent() {
  if (state.inspectorMode === "receipt") return renderReceiptViewer(state);
  if (state.inspectorMode === "json" && state.selectedJson) {
    return `
      <div class="inspector-section">
        <div class="panel-title">${escapeHtml(state.selectedJson.title)}</div>
        <pre class="preview">${pretty(state.selectedJson.value)}</pre>
      </div>
    `;
  }
  return renderArtifactPreview(state);
}

function renderInspector() {
  return `
    <aside class="inspector electrobun-webkit-app-region-no-drag ${state.inspectorOpen ? "open" : "collapsed"}">
      <button class="inspector-handle" data-action="toggle-inspector">Inspector</button>
      ${state.inspectorOpen ? `
        <div class="inspector-head">
          <strong>${state.inspectorMode === "receipt" ? "Receipt" : state.inspectorMode === "json" ? "Details" : "Artifact"}</strong>
          <button class="icon-button inspector-close electrobun-webkit-app-region-no-drag" data-close-inspector="true" data-action="close-inspector">Close</button>
        </div>
        ${renderInspectorContent()}
      ` : ""}
    </aside>
  `;
}

function render(options = {}) {
  const stickTranscript = options.forceTranscriptBottom === true || transcriptShouldStick();
  const isChat = state.view === "chat";
  const isTerminal = state.view === "terminal";
  const shouldFocusComposer = options.focusComposer === true || state.focusComposer === true || (isChat && !state.busy && !state.inspectorOpen);
  if (!isTerminal) detachTerminalView();
  document.querySelector("#app").innerHTML = `
    <div class="window-drag-zone electrobun-webkit-app-region-drag" style="app-region: drag" aria-hidden="true"></div>
    <div class="shell ${isChat ? "chat-shell" : ""} ${isTerminal ? "terminal-shell" : ""}">
      ${renderSidebar()}
      <section class="workspace ${isChat ? "chat-workspace electrobun-webkit-app-region-drag" : ""} ${isTerminal ? "terminal-workspace" : ""}">
        ${isChat || isTerminal ? "" : `<header class="topbar">
          ${evaluation ? '<small class="pilot-mode">Evaluation · Live inference off</small>' : renderProviderRail(state)}
          <div class="top-actions">
            ${state.busy ? `<span class="busy">${statusDot(true)} Working</span>` : `<span>${statusDot(state.bridgeOk)} Bridge</span>`}
            <button class="icon-button" data-action="refresh-all">Refresh</button>
          </div>
        </header>`}
        <main class="content">${renderView()}</main>
      </section>
      ${renderInspector()}
      ${state.toast ? `<div class="toast">${escapeHtml(state.toast)}</div>` : ""}
    </div>
  `;
  const transcript = document.querySelector("[data-transcript]");
  if (transcript && stickTranscript) {
    scheduleTranscriptBottom();
  }
  if (isTerminal) {
    // WebKit may suspend painting when the window is obscured.
    mountTerminalView({ bridgeBase: state.bridgeBase });
  }
  if (shouldFocusComposer && state.view === "chat" && !state.inspectorOpen) {
    requestAnimationFrame(() => {
      const composer = document.querySelector("[data-composer-input]");
      if (composer && !state.busy) {
        composer.focus();
        composer.selectionStart = composer.value.length;
        composer.selectionEnd = composer.value.length;
        state.focusComposer = false;
      }
    });
  }
}

function clockIsVisible() {
  return state.view === "chat" && !(state.universalMessages || []).length;
}

function scheduleClockTick() {
  if (clockTimer) {
    clearTimeout(clockTimer);
    clockTimer = null;
  }
  const now = new Date();
  const nextMinuteDelay = (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 80;
  clockTimer = setTimeout(() => {
    if (clockIsVisible()) render();
    scheduleClockTick();
  }, Math.max(250, nextMinuteDelay));
}

async function handleAction(action) {
  if (action === "refresh-all") return refreshAll();
  if (action === "toggle-inspector") {
    state.inspectorOpen = !state.inspectorOpen;
    render();
    return;
  }
  if (action === "close-inspector") {
    closeInspector();
    return;
  }
  if (action === "go-surface") { state.view = "surface"; render(); return; }
  if (action === "go-chat") { state.view = "chat"; state.inspectorOpen = false; state.focusComposer = true; render({ focusComposer: true }); return; }
  if (action === "go-receipts") { state.view = "receipts"; render(); return; }
  if (action === "go-health") { state.view = "health"; render(); return; }
  if (action === "run-surface") return runSurface();
  if (action === "run-chat") return runChat();
  if (action === "run-universal-chat") return runUniversalChat();
  if (action === "run-learning") return runLearning();
  if (action === "run-snippet") return runSnippet();
  if (action === "terminal-new") { createSession(); return; }
  if (action === "terminal-restart") { restartSession(); return; }
  if (action === "terminal-clear") { clearTerminal(); return; }
  if (action === "terminal-close") { closeSession(); return; }
  if (action === "search-context") return searchContext();
  if (action === "refresh-context") { await refreshContext(); render(); return; }
  if (action === "refresh-receipts") { await refreshReceipts(); render(); return; }
  if (action === "refresh-health") { await refreshHealth(); render(); return; }
  if (action === "refresh-surface") { await refreshSurface(); render(); return; }
  if (action === "compact-context") return contextAction("/api/context/compact", "Context compact dry run");
  if (action === "prune-context") return contextAction("/api/context/prune", "Context prune dry run");
  if (action === "rebuild-context") return contextAction("/api/context/rebuild", "Context rebuild");
  if (action === "export-surface") return exportSurface();
  if (action === "open-latest-receipt") return openReceipt(state.latestReceipt?.receipt?.path);
  if (action === "open-surface-artifact") return openArtifact(state.surfaceResult?.outputPath || state.latestSurface?.outputPath);
  if (action === "open-surface-receipt") return openReceipt(state.surfaceResult?.receiptPath || state.latestSurface?.receipt?.receiptPath);
  if (action === "stop-helpers") {
    const result = await api("/api/helpers/stop", { method: "POST", body: { includeTui: false } });
    setInspectorJson("Stop helpers", result);
    await refreshHealth();
    render();
    return;
  }
  if (action === "copy-snippet-path" && state.snippetResult?.outputPath) {
    await navigator.clipboard.writeText(state.snippetResult.outputPath);
    setToast("Path copied");
  }
}

document.addEventListener("click", (event) => {
  const close = event.target.closest("[data-close-inspector]");
  if (!close) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  closeInspector();
}, true);

document.addEventListener("click", async (event) => {
  const nav = event.target.closest("[data-nav]");
  const control = event.target.closest("[data-station]");
  if (control) return interact(control.dataset.station,render);
  const composerMode = event.target.closest("[data-composer-mode]");
  const action = event.target.closest("[data-action]");
  const artifact = event.target.closest("[data-open-artifact]");
  const receipt = event.target.closest("[data-open-receipt]");
  const contextCard = event.target.closest("[data-context-card]");
  const inspectJson = event.target.closest("[data-inspect-json]");
  const copy = event.target.closest("[data-copy]");
  const copyContent = event.target.closest("[data-copy-content]");
  const handled = Boolean(nav || composerMode || action || artifact || receipt || contextCard || inspectJson || copy || copyContent);
  if (!handled) return;
  try {
    if (composerMode) {
      setUniversalMode(composerMode.dataset.composerMode);
      return;
    }
    if (nav) {
      if (nav.dataset.nav === "site") {
        event.preventDefault();
        await openMicroForgeSite();
        return;
      }
      state.view = nav.dataset.nav;
      if (state.view==="applications") return interact("refresh",render);
      render();
      return;
    }
    if (action) {
      event.preventDefault();
      event.stopPropagation();
      await handleAction(action.dataset.action);
      return;
    }
    if (artifact) {
      await openArtifact(artifact.dataset.openArtifact);
      return;
    }
    if (receipt) {
      await openReceipt(receipt.dataset.openReceipt);
      return;
    }
    if (contextCard) {
      const result = await api(`/api/context/card?id=${encodeURIComponent(contextCard.dataset.contextCard)}`);
      setInspectorJson("Context card", result.card);
      return;
    }
    if (inspectJson) {
      const key = inspectJson.dataset.inspectJson;
      setInspectorJson(key, (state.providers?.providers || state.health?.providers || {})[key]);
      return;
    }
    if (copy) {
      await navigator.clipboard.writeText(copy.dataset.copy);
      setToast("Copied");
      return;
    }
    if (copyContent && copyContent.dataset.copyContent === "artifact" && state.selectedArtifact) {
      await navigator.clipboard.writeText(state.selectedArtifact.content || "");
      setToast("Content copied");
    }
  } catch (error) {
    state.alerts = [...new Set([...(state.alerts || []), error.message])].slice(0, 4);
    state.busy = false;
    setToast(error.message);
  } finally {
    if (state.busy) {
      state.busy = false;
      render();
    }
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-composer-input]")) {
    state.universalDraft = event.target.value;
    event.target.style.height = "auto";
    event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`;
  }
});

document.addEventListener("change", (event) => {
  if (!event.target.matches("[data-composer-control]")) return;
  if (event.target.name === "mode") {
    setUniversalMode(event.target.value);
    return;
  }
  if (event.target.name === "provider") {
    state.universalProvider = event.target.value;
    state.universalModel = "";
    state.focusComposer = true;
    render({ focusComposer: true });
    return;
  }
  if (event.target.name === "modelRoute") {
    const route = parseComposerRouteValue(event.target.value);
    state.universalProvider = route.provider || "factforge_qwen_v3_8k";
    state.universalModel = route.model || "";
    state.focusComposer = true;
    render({ focusComposer: true });
    return;
  }
  if (event.target.name === "model") state.universalModel = event.target.value;
  if (event.target.name === "useContext") state.universalUseContext = event.target.checked;
});

document.addEventListener("keydown", async (event) => {
  const isPasteShortcut = (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "v";
  if (isPasteShortcut && editableTarget(event.target)) {
    void pasteIntoFocusedEditable(event.target);
    return;
  }

  if (!(event.target instanceof Element) || !event.target.matches("[data-composer-input]")) return;
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!state.busy) await runUniversalChat();
});

render();
scheduleClockTick();
refreshAll();
