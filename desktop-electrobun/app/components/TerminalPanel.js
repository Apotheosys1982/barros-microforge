import { Terminal } from "../vendor/xterm.mjs";
import { FitAddon } from "../vendor/addon-fit.mjs";
import { escapeHtml } from "./shared.js";

const DEFAULT_CWD = ".";

let terminal = null;
let fitAddon = null;
let socket = null;
let activeSessionId = null;
let sessions = new Map();
let buffers = new Map();
let resizeObserver = null;
let bridgeBase = "";
let connecting = false;
let retry = null;
let retryCount = 0;
let handshake = null;
let pending = "";
let attached = null;
// Only recover an unacknowledged creation when the snapshot identifies
// one new running shell. Never silently adopt another client's terminal.
let beforeCreate = null;
let notice = "";
let view = null;

function ready() {
  const current = sessions.get(activeSessionId);
  return socket?.readyState === WebSocket.OPEN && !pending && !notice &&
    attached === activeSessionId && current?.status === "running" && current.pid > 0;
}

function send(message) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

function setStatus(label, ok = false) {
  const node = document.querySelector("[data-terminal-status]");
  if (!node) return;
  node.innerHTML = `<span class="dot ${ok ? "ok" : "warn"}"></span>${escapeHtml(label)}`;
}

function setCwd(cwd) {
  const node = document.querySelector("[data-terminal-cwd]");
  if (node) node.textContent = cwd || DEFAULT_CWD;
}

function sessionLabel(session) {
  if (!session) return "No session";
  const name = session.name || "Shell";
  return `${name} · pid ${session.status === "running" ? session.pid : session.status}`;
}

function refreshSessionSelect() {
  const select = document.querySelector("[data-terminal-session-select]");
  if (!select) return;
  const values = [...sessions.values()];
  select.disabled = !!pending || socket?.readyState !== WebSocket.OPEN;
  select.innerHTML = values.length
    ? values.map((session) => `
      <option value="${escapeHtml(session.sessionId)}" ${session.sessionId === activeSessionId ? "selected" : ""}>
        ${escapeHtml(sessionLabel(session))}
      </option>
    `).join("")
    : `<option value="">No sessions</option>`;
  if (values.length && !sessions.has(activeSessionId)) {
    select.innerHTML = '<option value="" selected disabled>Select shell</option>' + select.innerHTML;
  }
}

function fitTerminal() {
  if (!terminal || !fitAddon) return;
  try {
    fitAddon.fit();
  } catch {
    // xterm can throw while its container is temporarily detached during a view render.
  }
}

function writeToActive(data) {
  if (!terminal || !data) return;
  terminal.write(data);
}

function reflect() {
  const current = sessions.get(activeSessionId);
  const online = socket?.readyState === WebSocket.OPEN;
  const label = notice || pending || (!online ? "disconnected" :
    current?.status === "closing" ? "closing" :
    current?.status === "exited" ? "session closed" : "select session");
  setStatus(ready() ? "connected" : label, ready());
  setCwd(current?.cwd);
  refreshSessionSelect();
  if (terminal) terminal.options.disableStdin = !ready();
  const status = document.querySelector("[data-terminal-status]");
  if (status) status.title = "WebView: " + document.visibilityState;
}

function restoreView() {
  reflect();
  if (!terminal) return;
  terminal.reset();
  writeToActive(buffers.get(activeSessionId));
  if (ready()) {
    terminal.focus();
    fitTerminal();
    send({ type: "session.resize", sessionId: activeSessionId, cols: terminal.cols, rows: terminal.rows });
  }
}

function appendBuffer(sessionId, data) {
  const existing = buffers.get(sessionId) || "";
  const next = `${existing}${data}`;
  buffers.set(sessionId, next.length > 240000 ? next.slice(-240000) : next);
}

function waitForSession(label) {
  pending = label;
  notice = "";
  clearTimeout(handshake);
  handshake = setTimeout(() => disconnect("session not confirmed"), 8000);
  reflect();
}

function selectSession(id) {
  if (pending || !sessions.has(id)) return;
  activeSessionId = id;
  attached = null;
  notice = "";
  if (sessions.get(id).status !== "running") return restoreView();
  waitForSession("attaching");
  if (!send({ type: "session.attach", sessionId: id })) disconnect("disconnected");
}

function handleSocketMessage(message) {
  const {type, session, sessionId, data} = message;
  if (type === "session.list") {
    // The server sends one authoritative snapshot per socket. Reconcile
    // before allocating, including when a create acknowledgement was lost.
    sessions = new Map(message.sessions.map(item => [item.sessionId, item]));
    if (pending !== "synchronizing") return reflect();
    clearTimeout(handshake);
    pending = "";
    if (beforeCreate) {
      const candidates = message.sessions.filter(item =>
        !beforeCreate.has(item.sessionId) && item.status === "running");
      beforeCreate = null;
      if (candidates.length === 1) return selectSession(candidates[0].sessionId);
      notice = "creation unconfirmed";
      return reflect();
    }
    if (activeSessionId) {
      if (sessions.has(activeSessionId)) return selectSession(activeSessionId);
      notice = "session unavailable";
      return reflect();
    }
    const running = message.sessions.filter(item => item.status === "running");
    if (!running.length) return createSession();
    return reflect();
  }
  if (type === "session.created" || type === "session.attached") {
    clearTimeout(handshake);
    beforeCreate = null;
    pending = notice = "";
    retryCount = 0;
    activeSessionId = session.sessionId;
    sessions.set(activeSessionId, session);
    attached = session.status === "running" ? activeSessionId : null;
    restoreView();
    return;
  }
  if (type === "session.status" || type === "session.closed") {
    const prev = sessions.get(session.sessionId);
    if (prev && prev.pid !== session.pid) return;
    sessions.set(session.sessionId, session);
    if (session.sessionId === attached && session.status !== "running") attached = null;
    if (prev?.status !== session.status) reflect();
    return;
  }
  if (type === "session.output") {
    appendBuffer(sessionId, data);
    if (sessionId === activeSessionId) writeToActive(data);
    return;
  }
  if (type === "session.error") {
    clearTimeout(handshake);
    pending = "";
    beforeCreate = null;
    notice = message.error || "terminal error";
    reflect();
  }
}

function disconnect(reason) {
  const old = socket;
  socket = null;
  attached = null;
  pending = "";
  notice = reason;
  clearTimeout(handshake);
  old?.close();
  reflect();
  if (view && !retry && retryCount < 4) {
    retry = setTimeout(connect, 300 * 2 ** retryCount++);
  }
}

async function connect() {
  clearTimeout(retry);
  retry = null;
  if (!view || connecting || socket) return;
  connecting = true;
  waitForSession("connecting");
  const controller = new AbortController();
  const expiry = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(bridgeBase + "/api/terminal/token", {
      cache: "no-store", signal: controller.signal
    });
    const token = await response.json();
    if (!response.ok || !token.ok || !token.wsUrl) throw Error("terminal ticket unavailable");
    const ws = new WebSocket(token.wsUrl);
    socket = ws;
    ws.addEventListener("open", () => {
      if (ws === socket) waitForSession("synchronizing");
    });
    ws.addEventListener("message", event => {
      if (ws !== socket) return;
      try { handleSocketMessage(JSON.parse(event.data)); }
      catch { disconnect("invalid terminal response"); }
    });
    ws.addEventListener("close", () => {
      if (ws === socket) disconnect("disconnected");
    });
    ws.addEventListener("error", () => {
      if (ws === socket) disconnect("terminal socket error");
    });
  } catch {
    disconnect("terminal unavailable");
  } finally {
    connecting = false;
    clearTimeout(expiry);
  }
}

function resume() {
  if (!view) return;
  if (!socket && !connecting) {
    retryCount = 0;
    void connect();
  }
  reflect();
  fitTerminal();
}

export function renderTerminalPanel() {
  return `
    <section class="terminal-page electrobun-webkit-app-region-no-drag">
      <header class="terminal-topbar">
        <div class="terminal-meta">
          <span class="terminal-status" data-terminal-status><span class="dot warn"></span>connecting</span>
          <strong>/bin/zsh -l -f</strong>
          <span class="terminal-cwd" data-terminal-cwd>${escapeHtml(DEFAULT_CWD)}</span>
        </div>
        <div class="terminal-controls">
          <select class="terminal-session-select" data-terminal-session-select aria-label="Terminal session">
            <option>No sessions</option>
          </select>
          <button class="icon-button" data-action="terminal-new">New</button>
          <button class="icon-button" data-action="terminal-restart">Restart</button>
          <button class="icon-button" data-action="terminal-clear">Clear</button>
          <button class="icon-button" data-action="terminal-close">Close</button>
        </div>
      </header>
      <div class="terminal-canvas-wrap">
        <div class="terminal-canvas" data-terminal-canvas></div>
      </div>
    </section>
  `;
}

export function mountTerminalView(options = {}) {
  const container = document.querySelector("[data-terminal-canvas]");
  if (!container) return;
  if (container === view) return resume();
  detachTerminalView();
  view = container;
  bridgeBase = options.bridgeBase || bridgeBase;
  void connect();
  terminal = new Terminal({
    allowProposedApi: false,
    cursorBlink: true,
    convertEol: false,
    scrollback: 8000,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
    fontSize: 13,
    lineHeight: 1.22,
    theme: {
      background: "#030507",
      foreground: "#eceff2",
      cursor: "#f3f5f7",
      selectionBackground: "#2f3b47",
      black: "#050709",
      red: "#ef6a66",
      green: "#4ecf8a",
      yellow: "#e4b354",
      blue: "#8fd8e8",
      magenta: "#b79cff",
      cyan: "#8fd8e8",
      white: "#f3f5f7",
      brightBlack: "#737b83",
      brightRed: "#ff8a86",
      brightGreen: "#6fe5a3",
      brightYellow: "#ffd273",
      brightBlue: "#aceaff",
      brightMagenta: "#ccb8ff",
      brightCyan: "#b9f3ff",
      brightWhite: "#ffffff"
    }
  });
  fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.open(container);
  terminal.onData((data) => {
    if (ready()) send({ type: "session.input", sessionId: activeSessionId, data });
  });
  terminal.onResize(({ cols, rows }) => {
    if (ready()) send({ type: "session.resize", sessionId: activeSessionId, cols, rows });
  });
  resizeObserver?.disconnect();
  resizeObserver = new ResizeObserver(() => requestAnimationFrame(fitTerminal));
  resizeObserver.observe(container);
  container.addEventListener("click", () => terminal?.focus());
  document.querySelector("[data-terminal-session-select]")?.addEventListener("change", (event) => {
    selectSession(event.target.value);
  });
  window.addEventListener("pageshow", resume);
  window.addEventListener("focus", resume);
  document.addEventListener("visibilitychange", resume);
  restoreView();
}

export function detachTerminalView() {
  view = null;
  clearTimeout(retry);
  retry = null;
  window.removeEventListener("pageshow", resume);
  window.removeEventListener("focus", resume);
  document.removeEventListener("visibilitychange", resume);
  resizeObserver?.disconnect();
  resizeObserver = null;
  terminal?.dispose();
  terminal = fitAddon = null;
}

export function createSession() {
  if (pending) return;
  if (socket?.readyState !== WebSocket.OPEN) return resume();
  beforeCreate = new Set(sessions.keys());
  waitForSession("starting");
  send({ type: "session.create", cwd: DEFAULT_CWD, cols: terminal?.cols || 120,
    rows: terminal?.rows || 32, name: "Shell " + (sessions.size + 1) });
}

export function restartSession() {
  if (pending) return;
  if (!sessions.has(activeSessionId)) return createSession();
  if (socket?.readyState !== WebSocket.OPEN) return resume();
  waitForSession("restarting");
  buffers.delete(activeSessionId);
  send({ type: "session.restart", sessionId: activeSessionId });
}

export function closeSession() {
  if (!ready()) return;
  attached = null;
  sessions.set(activeSessionId, { ...sessions.get(activeSessionId), status: "closing" });
  reflect();
  send({ type: "session.close", sessionId: activeSessionId });
}

export function clearTerminal() {
  if (activeSessionId) buffers.set(activeSessionId, "");
  terminal?.clear();
}
