import { WebSocketServer } from "ws";
import { assertTerminalUpgradeRequest } from "./terminalSecurity.js";
import { terminalSessionManager } from "./terminalSessionManager.js";

const MAX_WS_MESSAGE_BYTES = 128 * 1024;

function send(socket, value) {
  if (socket.readyState !== socket.OPEN) return;
  socket.send(JSON.stringify(value));
}

function sendError(socket, message, detail = null) {
  send(socket, {
    type: "session.error",
    ok: false,
    error: message,
    detail
  });
}

function parseMessage(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw);
  if (Buffer.byteLength(text, "utf8") > MAX_WS_MESSAGE_BYTES) {
    const error = new Error("Terminal WebSocket message is too large.");
    error.statusCode = 413;
    throw error;
  }
  return JSON.parse(text);
}

export function createTerminalWebSocketServer() {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  function handleMessage(socket, message, state) {
    const type = message.type;
    if (type === "session.create") {
      const session = terminalSessionManager.createSession({
        cwd: message.cwd,
        cols: message.cols,
        rows: message.rows,
        name: message.name
      });
      state.sessionIds.add(session.sessionId);
      send(socket, { type: "session.created", ok: true, session });
      return;
    }
    if (type === "session.attach") {
      const session = terminalSessionManager.getSessionStatus(message.sessionId);
      state.sessionIds.add(session.sessionId);
      send(socket, { type: "session.attached", ok: true, session });
      return;
    }
    if (type === "session.input") {
      terminalSessionManager.writeInput(message.sessionId, message.data || "");
      return;
    }
    if (type === "session.resize") {
      const session = terminalSessionManager.resizeSession(message.sessionId, message.cols, message.rows);
      send(socket, { type: "session.status", ok: true, session });
      return;
    }
    if (type === "session.interrupt") {
      const session = terminalSessionManager.interruptSession(message.sessionId);
      send(socket, { type: "session.status", ok: true, session });
      return;
    }
    if (type === "session.close") {
      const session = terminalSessionManager.closeSession(message.sessionId);
      send(socket, { type: "session.status", ok: true, session });
      return;
    }
    if (type === "session.restart") {
      const session = terminalSessionManager.restartSession(message.sessionId);
      state.sessionIds.add(session.sessionId);
      send(socket, { type: "session.created", ok: true, session });
      return;
    }
    if (type === "session.list") {
      send(socket, { type: "session.list", ok: true, sessions: terminalSessionManager.listSessions() });
      return;
    }
    sendError(socket, `Unknown terminal message type: ${type}`);
  }

  wss.on("connection", (socket) => {
    const state = { sessionIds: new Set() };
    const onOutput = ({ sessionId, data }) => {
      if (state.sessionIds.has(sessionId)) {
        send(socket, { type: "session.output", ok: true, sessionId, data });
      }
    };
    const onClosed = (session) => {
      if (state.sessionIds.has(session.sessionId)) {
        send(socket, { type: "session.closed", ok: true, session });
      }
    };
    terminalSessionManager.on("session.output", onOutput);
    terminalSessionManager.on("session.closed", onClosed);

    send(socket, {
      type: "session.list",
      ok: true,
      sessions: terminalSessionManager.listSessions()
    });

    socket.on("message", (raw) => {
      try {
        handleMessage(socket, parseMessage(raw), state);
      } catch (error) {
        sendError(socket, error.message || "Terminal WebSocket message failed.");
      }
    });

    socket.on("close", () => {
      terminalSessionManager.off("session.output", onOutput);
      terminalSessionManager.off("session.closed", onClosed);
    });
  });

  return {
    handleUpgrade(request, socket, head) {
      try {
        assertTerminalUpgradeRequest(request);
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      } catch (error) {
        const status = error.statusCode || 403;
        socket.write(`HTTP/1.1 ${status} Forbidden\r\nConnection: close\r\n\r\n`);
        socket.destroy();
      }
    },
    close() {
      for (const client of wss.clients) {
        client.close();
      }
      wss.close();
    }
  };
}
