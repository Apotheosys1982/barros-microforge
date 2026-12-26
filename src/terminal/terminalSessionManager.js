import EventEmitter from "node:events";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import pty from "@lydell/node-pty";
import {
  buildTerminalEnvironment,
  DEFAULT_TERMINAL_CWD,
  DEFAULT_TERMINAL_SHELL,
  DEFAULT_TERMINAL_SHELL_ARGS
} from "./shellEnvironment.js";

const MAX_SESSIONS = Number(process.env.MICROFORGE_TERMINAL_MAX_SESSIONS || 6);
const MAX_INPUT_BYTES = 64 * 1024;
const MIN_COLS = 20;
const MIN_ROWS = 6;
const MAX_COLS = 320;
const MAX_ROWS = 120;

function clampNumber(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

function resolveCwd(rawCwd) {
  const cwd = fs.realpathSync(path.resolve(DEFAULT_TERMINAL_CWD, rawCwd || "."));
  const rel = path.relative(DEFAULT_TERMINAL_CWD, cwd);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel) || !fs.statSync(cwd).isDirectory()) {
    throw new Error("Choose a directory inside the operator workspace.");
  }
  return cwd;
}

function publicSession(session) {
  return {
    sessionId: session.sessionId,
    pid: session.pid,
    shell: session.shell,
    cwd: session.cwd,
    name: session.name,
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    rows: session.rows,
    cols: session.cols,
    status: session.status,
    exitCode: session.exitCode,
    ownedByMicroForge: true
  };
}

function spawnConfig(shell) {
  if (shell === DEFAULT_TERMINAL_SHELL) return { command: shell, args: DEFAULT_TERMINAL_SHELL_ARGS };
  return { command: shell, args: [] };
}

export class TerminalSessionManager extends EventEmitter {
  constructor() {
    super();
    this.sessions = new Map();
  }

  listSessions() {
    return [...this.sessions.values()].map(publicSession);
  }

  getSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) {
      const error = new Error(`Terminal session not found: ${sessionId}`);
      error.statusCode = 404;
      throw error;
    }
    return session;
  }

  getSessionStatus(sessionId) {
    return publicSession(this.getSession(sessionId));
  }

  createSession(options = {}) {
    const runningCount = [...this.sessions.values()].filter((session) => session.status === "running").length;
    if (runningCount >= MAX_SESSIONS) {
      const error = new Error(`Terminal session limit reached (${MAX_SESSIONS}).`);
      error.statusCode = 429;
      throw error;
    }

    const sessionId = options.sessionId || `term_${randomUUID()}`;
    if (this.sessions.has(sessionId) && this.sessions.get(sessionId).status === "running") {
      return publicSession(this.sessions.get(sessionId));
    }

    const cols = clampNumber(options.cols, 100, MIN_COLS, MAX_COLS);
    const rows = clampNumber(options.rows, 30, MIN_ROWS, MAX_ROWS);
    const cwd = resolveCwd(options.cwd);
    const name = options.name || `Shell ${this.sessions.size + 1}`;
    const shell = options.shell || DEFAULT_TERMINAL_SHELL;
    const spawn = spawnConfig(shell);
    const now = new Date().toISOString();
    const terminal = pty.spawn(spawn.command, spawn.args, {
      name: "xterm-256color",
      cols,
      rows,
      cwd,
      env: buildTerminalEnvironment()
    });

    const session = {
      sessionId,
      pid: terminal.pid,
      shell,
      cwd,
      name,
      terminal,
      createdAt: now,
      lastActivityAt: now,
      rows,
      cols,
      status: "running",
      exitCode: null,
      ownedByMicroForge: true
    };

    terminal.onData((data) => {
      session.lastActivityAt = new Date().toISOString();
      this.emit("session.output", { sessionId, data });
    });
    terminal.onExit(({ exitCode, signal }) => {
      session.status = "exited";
      session.exitCode = exitCode;
      session.exitSignal = signal || null;
      session.lastActivityAt = new Date().toISOString();
      this.emit("session.closed", publicSession(session));
      if (session.closeReason) {
        this.sessions.delete(sessionId);
      }
    });

    this.sessions.set(sessionId, session);
    this.emit("session.created", publicSession(session));
    return publicSession(session);
  }

  writeInput(sessionId, data) {
    const session = this.getSession(sessionId);
    if (session.status !== "running") return publicSession(session);
    const input = String(data ?? "");
    if (Buffer.byteLength(input, "utf8") > MAX_INPUT_BYTES) {
      const error = new Error("Terminal input chunk is too large.");
      error.statusCode = 413;
      throw error;
    }
    session.lastActivityAt = new Date().toISOString();
    session.terminal.write(input);
    return publicSession(session);
  }

  resizeSession(sessionId, cols, rows) {
    const session = this.getSession(sessionId);
    if (session.status !== "running") return publicSession(session);
    session.cols = clampNumber(cols, session.cols, MIN_COLS, MAX_COLS);
    session.rows = clampNumber(rows, session.rows, MIN_ROWS, MAX_ROWS);
    session.lastActivityAt = new Date().toISOString();
    session.terminal.resize(session.cols, session.rows);
    return publicSession(session);
  }

  interruptSession(sessionId) {
    return this.writeInput(sessionId, "\x03");
  }

  closeSession(sessionId) {
    const session = this.getSession(sessionId);
    if (session.status === "running") {
      session.status = "closing";
      session.lastActivityAt = new Date().toISOString();
      session.terminal.kill();
    }
    return publicSession(session);
  }

  restartSession(sessionId) {
    const existing = this.getSession(sessionId);
    const nextOptions = {
      sessionId,
      name: existing.name,
      cwd: existing.cwd,
      cols: existing.cols,
      rows: existing.rows,
      shell: existing.shell
    };
    if (existing.status === "running") {
      existing.terminal.kill();
    }
    this.sessions.delete(sessionId);
    return this.createSession(nextOptions);
  }

  cleanupAll(reason = "cleanup") {
    const closed = [];
    let removedExited = 0;
    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.status === "running") {
        session.status = "closing";
        session.lastActivityAt = new Date().toISOString();
        session.closeReason = reason;
        session.terminal.kill();
        closed.push(publicSession(session));
      } else {
        this.sessions.delete(sessionId);
        removedExited += 1;
      }
    }
    return { ok: true, reason, closedCount: closed.length, removedExited, sessions: closed };
  }
}

export const terminalSessionManager = new TerminalSessionManager();
export const TERMINAL_SESSION_LIMIT = MAX_SESSIONS;
