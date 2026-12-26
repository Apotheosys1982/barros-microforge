import crypto from "node:crypto";
import { assertLocalRequest, isAllowedOrigin } from "../bridge-security.js";

const TERMINAL_TOKEN = crypto.randomBytes(32).toString("base64url");

export function getTerminalBridgeToken() {
  return TERMINAL_TOKEN;
}

export function validateTerminalBridgeToken(token) {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token)
    && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(TERMINAL_TOKEN));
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
