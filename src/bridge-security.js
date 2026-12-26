import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./router.js";
import { sanitizeText } from "./providers/types.js";

export const BRIDGE_HOST = "127.0.0.1";
export const DEFAULT_BRIDGE_PORT = Number(process.env.MICROFORGE_BRIDGE_PORT || 38731);
export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_ARTIFACT_BYTES = 1024 * 1024;

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-proj-[A-Za-z0-9_-]{20,}\b/g,
  /\bnvapi-[A-Za-z0-9_-]{20,}\b/g,
  /\bor-[A-Za-z0-9_-]{20,}\b/g,
  /\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g
];

const BLOCKED_SEGMENTS = new Set([
  ".git",
  ".netlify",
  "runtime",
  ".hg",
  ".svn",
  "node_modules"
]);

function redactString(value) {
  let output = sanitizeText(String(value ?? ""));
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, "[REDACTED_SECRET]");
  }
  output = output.replace(/((?:api[_-]?key|secret|token|password)\s*[:=]\s*)[^\s"'`]+/gi, "$1[REDACTED_SECRET]");
  return output;
}

export function redactSecrets(value) {
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => {
      if (/(api[_-]?key|secret|token|password|credential)/i.test(key)) {
        return [key, nested ? "[REDACTED_SECRET]" : nested];
      }
      return [key, redactSecrets(nested)];
    }));
  }
  return value;
}

export function jsonHeaders(origin = null) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  };
  if (origin && isAllowedOrigin(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["vary"] = "origin";
  }
  headers["access-control-allow-methods"] = "GET,POST,OPTIONS";
  headers["access-control-allow-headers"] = "content-type";
  return headers;
}

export function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin === "null") return false;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(origin);
}

export function assertLocalRequest(request) {
  const remote = request.socket?.remoteAddress || "";
  const origin = request.headers.origin || "";
  const remoteOk = remote === BRIDGE_HOST || remote === "::ffff:127.0.0.1" || remote === "::1";
  if (!remoteOk) {
    const error = new Error("Bridge accepts local requests only.");
    error.statusCode = 403;
    throw error;
  }
  const port = request.socket.localPort;
  const host = request.headers.host;
  if (!["127.0.0.1:" + port, "localhost:" + port].includes(host)
    || (origin && origin !== "http://" + host)
    || ["cross-site", "same-site"].includes(request.headers["sec-fetch-site"])
    || !isAllowedOrigin(origin)) {
    const error = new Error("Bridge origin is not allowed.");
    error.statusCode = 403;
    throw error;
  }
}

export async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString("utf8");
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
  }
  if (!body.trim()) return {};
  try {
    const value = JSON.parse(body);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    const error = new Error("Request body must be a JSON object.");
    error.statusCode = 400;
    throw error;
  }
}

function assertSafeProjectFile(resolvedPath) {
  const relative = path.relative(PROJECT_ROOT, resolvedPath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    const error = new Error("File access is restricted to the MicroForge project root.");
    error.statusCode = 403;
    throw error;
  }
  const segments = relative.split(path.sep);
  if (segments.some((segment) => BLOCKED_SEGMENTS.has(segment))) {
    const error = new Error("Blocked project directory.");
    error.statusCode = 403;
    throw error;
  }
  const base = path.basename(resolvedPath);
  if (/^\.env(?:\.|$)|(?:api[_-]?key|secret|credential|token)/i.test(base)) {
    const error = new Error("Credential-like files are not served by the bridge.");
    error.statusCode = 403;
    throw error;
  }
}

export function resolveProjectFile(rawPath) {
  if (!rawPath || typeof rawPath !== "string") {
    const error = new Error("A project file path is required.");
    error.statusCode = 400;
    throw error;
  }
  const resolved = path.resolve(path.isAbsolute(rawPath) ? rawPath : path.join(PROJECT_ROOT, rawPath));
  assertSafeProjectFile(resolved);
  return resolved;
}

export async function readSafeArtifact(rawPath) {
  const filePath = resolveProjectFile(rawPath);
  const canonical = await fs.realpath(filePath);
  assertSafeProjectFile(canonical);
  if (canonical !== filePath) throw Object.assign(new Error("Linked artifacts are not supported."), {statusCode:403});
  const stat = await fs.stat(canonical);
  if (!stat.isFile()) {
    const error = new Error("Requested path is not a file.");
    error.statusCode = 400;
    throw error;
  }
  const tooLarge = stat.size > MAX_ARTIFACT_BYTES;
  let buffer;
  if (tooLarge) {
    const handle = await fs.open(filePath, "r");
    try {
      buffer = Buffer.alloc(MAX_ARTIFACT_BYTES);
      const read = await handle.read(buffer, 0, MAX_ARTIFACT_BYTES, 0);
      buffer = buffer.subarray(0, read.bytesRead);
    } finally {
      await handle.close();
    }
  } else {
    buffer = await fs.readFile(filePath);
  }
  const content = buffer.toString("utf8");
  const redacted = redactString(content);
  let parsedJson = null;
  try {
    parsedJson = JSON.parse(redacted);
  } catch {
    parsedJson = null;
  }
  return {
    ok: true,
    path: filePath,
    relativePath: path.relative(PROJECT_ROOT, filePath),
    size: stat.size,
    truncated: tooLarge,
    content: redacted,
    parsedJson,
    previewLines: redacted.split(/\r?\n/).slice(0, 120)
  };
}

export function safeJson(value) {
  return JSON.stringify(redactSecrets(value), null, 2);
}
