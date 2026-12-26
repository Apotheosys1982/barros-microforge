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
let connectPromise = null;
let bridgeBase = "";
let toast = () => {};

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
  return `${name} · pid ${session.pid || "closed"}`;
}

function refreshSessionSelect() {
  const select = document.querySelector("[data-terminal-session-select]");
  if (!select) return;
  const values = [...sessions.values()];
  select.innerHTML = values.length
    ? values.map((session) => `
      <option value="${escapeHtml(session.sessionId)}" ${session.sessionId === activeSessionId ? "selected" : ""}>
        ${escapeHtml(sessionLabel(session))}
      </option>
    `).join("")
    : `<option value="">No sessions</option>`;
}

function fitTerminal() {
  if (!terminal || !fitAddon) return;
  try {
    fitAddon.fit();
    if (activeSessionId) {
      send({
        type: "session.resize",
        sessionId: activeSessionId,
        cols: terminal.cols,
        rows: terminal.rows
      });
    }
  } catch {
    // xterm can throw while its container is temporarily detached during a view render.
  }
}

function writeToActive(data) {
  if (!terminal || !data) return;
  terminal.write(data);
}

function setActiveSession(sessionId, { clear = true } = {}) {
  if (!sessionId || !sessions.has(sessionId)) return;
  activeSessionId = sessionId;
  const session = sessions.get(sessionId);
  setCwd(session.cwd);
  refreshSessionSelect();
  if (terminal && clear) {
    terminal.clear();
    terminal.write(buffers.get(sessionId) || "");
  }
  fitTerminal();
  terminal?.focus();
}

function appendBuffer(sessionId, data) {
  const existing = buffers.get(sessionId) || "";
  const next = `${existing}${data}`;
  buffers.set(sessionId, next.length > 240000 ? next.slice(-240000) : next);
}

function handleSocketMessage(message) {
  if (message.type === "session.list") {
    sessions = new Map((message.sessions || []).map((session) => [session.sessionId, session]));
    refreshSessionSelect();
    return;
  }
  if (message.type === "session.created" || message.type === "session.attached") {
    const session = message.session;
    sessions.set(session.sessionId, session);
    if (!buffers.has(session.sessionId)) buffers.set(session.sessionId, "");
    setActiveSession(session.sessionId);
    setStatus("connected", true);
    return;
  }
  if (message.type === "session.status") {
    if (message.session?.sessionId) {
      sessions.set(message.session.sessionId, message.session);
      refreshSessionSelect();
    }
    return;
  }
  if (message.type === "session.output") {
    appendBuffer(message.sessionId, message.data);
    if (message.sessionId === activeSessionId) writeToActive(message.data);
    return;
  }
  if (message.type === "session.closed") {
    if (message.session?.sessionId) {
      sessions.set(message.session.sessionId, message.session);
      refreshSessionSelect();
      if (message.session.sessionId === activeSessionId) setStatus("session closed", false);
    }
    return;
  }
  if (message.type === "session.error") {
    setStatus(message.error || "terminal error", false);
  }
}

async function connect() {
  if (socket && socket.readyState === WebSocket.OPEN) return socket;
  if (connectPromise) return connectPromise;
  connectPromise = (async () => {
    const response = await fetch(`${bridgeBase}/api/terminal/token`);
    const token = await response.json();
    if (!response.ok || token.ok === false || !token.wsUrl) {
      throw new Error(token.error || "Terminal bridge token failed.");
    }
    socket = new WebSocket(token.wsUrl);
    socket.addEventListener("open", () => {
      setStatus("connected", true);
      socket.send(JSON.stringify({ type: "session.list" }));
      // Only the opening socket may allocate the first PTY. Mount can
      // resume before session.created arrives, including after a re-render.
      if (activeSessionId) send({ type: "session.attach", sessionId: activeSessionId });
      else createSession();
    });
    socket.addEventListener("message", (event) => {
      try {
        handleSocketMessage(JSON.parse(event.data));
      } catch (error) {
        setStatus(error.message || "terminal parse error", false);
      }
    });
    socket.addEventListener("close", () => setStatus("disconnected", false));
    socket.addEventListener("error", () => setStatus("terminal socket error", false));
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    return socket;
  })().finally(() => {
    connectPromise = null;
  });
  return connectPromise;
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

export async function mountTerminalView(options = {}) {
  bridgeBase = options.bridgeBase || bridgeBase;
  toast = options.toast || toast;
  const container = document.querySelector("[data-terminal-canvas]");
  if (!container) return;
  if (terminal) terminal.dispose();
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
    if (activeSessionId) send({ type: "session.input", sessionId: activeSessionId, data });
  });
  terminal.onResize(({ cols, rows }) => {
    if (activeSessionId) send({ type: "session.resize", sessionId: activeSessionId, cols, rows });
  });
  resizeObserver?.disconnect();
  resizeObserver = new ResizeObserver(() => requestAnimationFrame(fitTerminal));
  resizeObserver.observe(container);
  container.addEventListener("click", () => terminal?.focus());
  document.querySelector("[data-terminal-session-select]")?.addEventListener("change", (event) => {
    setActiveSession(event.target.value);
  });
  requestAnimationFrame(() => {
    fitTerminal();
    if (activeSessionId && buffers.has(activeSessionId)) {
      terminal.write(buffers.get(activeSessionId));
      setActiveSession(activeSessionId, { clear: false });
    }
  });
  try {
    await connect();
    if (socket?.readyState === WebSocket.OPEN && activeSessionId) {
      const running = sessions.get(activeSessionId)?.status === "running";
      setStatus(running ? "connected" : "session closed", running);
    }
  } catch (error) {
    setStatus(error.message, false);
    toast(error.message);
  }
}

export function detachTerminalView() {
  resizeObserver?.disconnect();
  resizeObserver = null;
  if (terminal) {
    terminal.dispose();
    terminal = null;
    fitAddon = null;
  }
}

export function createSession() {
  const cols = terminal?.cols || 120;
  const rows = terminal?.rows || 32;
  send({ type: "session.create", cwd: DEFAULT_CWD, cols, rows, name: `Shell ${sessions.size + 1}` });
}

export function restartSession() {
  if (!activeSessionId) return createSession();
  buffers.set(activeSessionId, "");
  send({ type: "session.restart", sessionId: activeSessionId });
}

export function closeSession() {
  if (!activeSessionId) return;
  send({ type: "session.close", sessionId: activeSessionId });
}

export function clearTerminal() {
  if (activeSessionId) buffers.set(activeSessionId, "");
  terminal?.clear();
}
