import crypto from "node:crypto";
import { assertLocalRequest, isAllowedOrigin } from "../bridge-security.js";

// Opaque one-use upgrade tickets. Attached sessions retain the existing lifecycle.
const tickets = new Map();
const ttl = 30_000;
export function getTerminalBridgeToken() {
  const now = performance.now();
  for (const [token, expiry] of tickets) if (expiry <= now) tickets.delete(token);
  if (tickets.size >= 64) throw forbidden("Too many pending terminal requests.", 429);
  const ticket = crypto.randomBytes(32).toString("base64url");
  tickets.set(ticket, now + ttl);
  return ticket;
}

export function validateTerminalBridgeToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const expiry = tickets.get(token);
  tickets.delete(token);
  return expiry !== undefined && expiry > performance.now();
}

function forbidden(message, statusCode = 403) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function assertTerminalUpgradeRequest(request) {
  assertLocalRequest(request);
  const url = new URL(request.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/api/terminal/ws") {
    throw forbidden("Unknown WebSocket endpoint.", 404);
  }
  if (!isAllowedOrigin(request.headers.origin || "")) {
    throw forbidden("Terminal WebSocket origin is not allowed.");
  }
  const token = url.searchParams.get("k") || url.searchParams.get("token") || "";
  if (!validateTerminalBridgeToken(token)) {
    throw forbidden("Terminal WebSocket token is invalid.");
  }
}
