#!/usr/bin/env node

import http from "node:http";
import fssync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_BRIDGE_PORT, BRIDGE_HOST, assertLocalRequest, readJsonBody, jsonHeaders, safeJson } from "./bridge-security.js";
import { bridgeRouteManifest, routeBridgeRequest, sendJson } from "./bridge-routes.js";
import { PROJECT_ROOT, REPORT_FILES } from "./router.js";
import { createTerminalWebSocketServer } from "./terminal/terminalWebSocket.js";
import { terminalSessionManager } from "./terminal/terminalSessionManager.js";

const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const SOURCE_GUI_ROOT = path.join(PROJECT_ROOT, "desktop-electrobun", "app");
const PACKAGED_GUI_ROOT = path.join(
  PROJECT_ROOT,
  "desktop-electrobun",
  "build",
  "dev-macos-arm64",
  "MicroForge-dev.app",
  "Contents",
  "Resources",
  "app",
  "views",
  "main"
);
const DEFAULT_GUI_ROOT = fssync.existsSync(path.join(PACKAGED_GUI_ROOT, "index.html"))
  ? PACKAGED_GUI_ROOT
  : SOURCE_GUI_ROOT;
const GUI_ROOT = path.resolve(process.env.MICROFORGE_GUI_ROOT || DEFAULT_GUI_ROOT);

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function parseArgs(argv = process.argv.slice(2)) {
  const args = { check: false, port: DEFAULT_BRIDGE_PORT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--check") args.check = true;
    if (arg === "--port") {
      args.port = Number(argv[index + 1] || DEFAULT_BRIDGE_PORT);
      index += 1;
    }
    if (arg.startsWith("--port=")) args.port = Number(arg.split("=")[1] || DEFAULT_BRIDGE_PORT);
  }
  return args;
}

async function ensureDirs() {
  await Promise.all([
    fs.mkdir(path.join(PROJECT_ROOT, "reports"), { recursive: true }),
    fs.mkdir(RECEIPTS_DIR, { recursive: true })
  ]);
}

async function writeMarkdown(filePath, lines) {
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

const stationKey = process.env.MF_STATION;
delete process.env.MF_STATION;
let station;
async function workstation(request,response,origin) {
  if (request.method !== "POST" || origin !== "http://"+request.headers.host ||
      process.env.MICROFORGE_MODEL_FREE !== "1" || !stationKey ||
      request.headers["x-mf-station"] !== stationKey || request.headers["content-type"] !== "application/json") {
    return sendJson(response,403,{error:"Native evaluation session required."},origin);
  }
  try {
    const data=await readJsonBody(request);
    const {type,id,action,proposal}=data;
    const keys=Object.keys(data).sort().join(",");
    if (JSON.stringify(data).length>2048 || !(
        (type==="inspect" && keys==="id,type") ||
        (type==="propose" && keys==="action,id,type") ||
        (["reject","approve"].includes(type) && keys==="proposal,type")
    )) throw Error("Invalid request");
    station ??= import("../platform/host.js").then(({Host})=>new Host());
    const host=await station;
    const reply=type==="inspect"?await host.inspect(id):type==="propose"?
        await host.propose(id,action):await host.decide(proposal,type);
    response.writeHead(200,{...jsonHeaders(origin),"Cache-Control":"no-store"});
    response.end(JSON.stringify(reply));
  } catch {
    sendJson(response,409,{error:"Request refused or operation failed. Check the separate runtime, verified supply, port and receipts."},origin);
  }
}

function createBridgeServer() {
  const terminalWs = createTerminalWebSocketServer();
  const server = http.createServer(async (request, response) => {
    const origin = request.headers.origin || null;
    try {
      assertLocalRequest(request);
      if (request.url==="/api/workstation") return await workstation(request,response,origin);
      if (request.method === "OPTIONS") {
        response.writeHead(204, jsonHeaders(origin));
        response.end();
        return;
      }
      if (request.url === "/" || request.url === "/api") {
        sendJson(response, 200, bridgeRouteManifest(), origin);
        return;
      }
      if (request.url?.startsWith("/app/")) {
        await serveGuiAsset(request, response);
        return;
      }
      const result = await routeBridgeRequest(request);
      sendJson(response, 200, result, origin);
    } catch (error) {
      sendJson(response, error.statusCode || 500, {
        ok: false,
        error: error.message || "Bridge request failed."
      }, origin);
    }
  });
  server.on("upgrade", (request, socket, head) => {
    terminalWs.handleUpgrade(request, socket, head);
  });
  server.on("close", () => {
    terminalWs.close();
    terminalSessionManager.cleanupAll("bridge_close");
  });
  return server;
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  return "application/octet-stream";
}

async function serveGuiAsset(request, response) {
  const url = new URL(request.url, "http://127.0.0.1");
  const rawPath = url.pathname === "/app/" ? "/app/index.html" : url.pathname;
  const relativePath = decodeURIComponent(rawPath.replace(/^\/app\/?/, "")) || "index.html";
  const resolved = path.resolve(GUI_ROOT, relativePath);
  const relative = path.relative(GUI_ROOT, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative) || (await fs.realpath(resolved).catch(() => null)) !== resolved) {
    response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    response.end("Forbidden");
    return;
  }
  const buffer = await fs.readFile(resolved);
  response.writeHead(200, {
    "content-type": contentType(resolved),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
  });
  response.end(buffer);
}

export async function startBridgeServer(options = {}) {
  const host = BRIDGE_HOST;
  const requestedPort = Number(options.port || DEFAULT_BRIDGE_PORT);
  const server = createBridgeServer();
  let port = requestedPort;
  while (port < requestedPort + 20) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (error) => {
          server.off("listening", onListening);
          reject(error);
        };
        const onListening = () => {
          server.off("error", onError);
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, host);
      });
      return {
        ok: true,
        server,
        host,
        port,
        baseUrl: `http://${host}:${port}`
      };
    } catch (error) {
      if (process.env.MICROFORGE_STRICT_PORT === "1" || error.code !== "EADDRINUSE") throw error;
      port += 1;
    }
  }
  throw new Error(`Could not bind MicroForge bridge near port ${requestedPort}.`);
}

async function closeServer(server) {
  if (!server) return;
  terminalSessionManager.cleanupAll("bridge_check_close");
  await new Promise((resolve) => server.close(resolve));
}

async function requestJson(baseUrl, endpoint, options = {}) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { ok: false, error: text };
  }
  return { ok: response.ok && json.ok !== false, status: response.status, json };
}

async function writeBridgeReports({ baseUrl, checks, receipts }) {
  await ensureDirs();
  const bridgeReport = await writeMarkdown(REPORT_FILES.bridgeServer, [
    "# Bridge Server Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Bind host: ${BRIDGE_HOST}`,
    `Base URL: ${baseUrl}`,
    "Network exposure: localhost only.",
    "",
    "## Endpoint Checks",
    "",
    ...checks.map((check) => `- ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail || ""}`),
    "",
    "## Security",
    "",
    "- The bridge does not expose arbitrary shell commands.",
    "- File reads are clamped to the MicroForge project root.",
    "- Credential-like files and key-like values are blocked/redacted.",
    "- Cloud completion remains governed by existing MicroForge provider policy.",
    "- Ornith 9B is available only when the resource policy explicitly enables it and is never auto-started."
  ]);
  const desktopTestReport = await writeMarkdown(REPORT_FILES.desktopTest, [
    "# Desktop Test Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Tests were executed through the localhost bridge, which is the same approved control surface used by the Electrobun GUI.",
    "",
    ...checks.map((check) => `- ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail || ""}`),
    "",
    "## Receipts",
    "",
    ...Object.entries(receipts).map(([key, value]) => `- ${key}: ${value}`)
  ]);
  return { bridgeReport, desktopTestReport };
}

export async function runBridgeCheck(options = {}) {
  await ensureDirs();
  const started = await startBridgeServer({ port: options.port || DEFAULT_BRIDGE_PORT });
  const checks = [];
  const receipts = {};
  try {
    const health = await requestJson(started.baseUrl, "/api/health");
    const ready = await requestJson(started.baseUrl, "/api/ready");
    checks.push({name:"Bridge readiness",ok:ready.ok && ready.json.projectRoot === PROJECT_ROOT,detail:ready.json.service});
    checks.push({ name: "Bridge health endpoint", ok: health.ok, detail: health.json.diagnostics || started.baseUrl });

    const providers = await requestJson(started.baseUrl, "/api/providers");
    checks.push({ name: "Provider endpoint", ok: providers.ok && Boolean(providers.json.providers?.apfel), detail: "providers inspected" });

    const processes = await requestJson(started.baseUrl, "/api/processes");
    checks.push({ name: "Process endpoint", ok: processes.ok, detail: processes.json.diagnosticState === "unavailable" ? "Process inspection unavailable" : `${processes.json.processes?.length || 0} MicroForge processes` });

    const contextRecent = await requestJson(started.baseUrl, "/api/context/recent?limit=5");
    checks.push({ name: "Context recent endpoint", ok: contextRecent.ok, detail: `${contextRecent.json.cards?.length || 0} cards` });

    const surface = await requestJson(started.baseUrl, "/api/surface/run", {
      method: "POST",
      body: {
        provider: "mock",
        fallbackPolicy: "none",
        instruction: "Create a SurfaceSpec for a seller lead form with name, phone, email, property address, selling timeline, and notes.",
        useContext: false
      }
    });
    checks.push({ name: "SurfaceSpec bridge run", ok: surface.ok && surface.json.ok, detail: surface.json.outputPath || surface.json.error || "" });

    if (surface.json.outputPath) {
      const artifact = await requestJson(started.baseUrl, `/api/artifact?path=${encodeURIComponent(surface.json.outputPath)}`);
      checks.push({ name: "Artifact preview", ok: artifact.ok && Boolean(artifact.json.content), detail: artifact.json.relativePath || "" });
      const exported = await requestJson(started.baseUrl, "/api/surface/export", {
        method: "POST",
        body: { path: surface.json.outputPath }
      });
      checks.push({ name: "Surface export", ok: exported.ok && exported.json.ok, detail: exported.json.exportPath || "" });
    }

    const learning = await requestJson(started.baseUrl, "/api/learning/run", {
      method: "POST",
      body: {
        provider: "mock",
        fallbackPolicy: "none",
        topic: "PHP form validation",
        language: "php",
        instruction: "Explain a compact PHP validator for name, phone, email, selling timeline, and notes.",
        useContext: true
      }
    });
    checks.push({ name: "Learning Lab bridge run", ok: learning.ok && learning.json.ok, detail: learning.json.outputPath || "" });

    const chat = await requestJson(started.baseUrl, "/api/chat/run", {
      method: "POST",
      body: {
        provider: "mock",
        fallbackPolicy: "none",
        message: "Explain the PHP validator from Learning Lab in plain English.",
        useContext: true
      }
    });
    checks.push({ name: "Chat with context bridge run", ok: chat.ok && chat.json.ok, detail: chat.json.outputPath || "" });

    const snippet = await requestJson(started.baseUrl, "/api/snippet/run", {
      method: "POST",
      body: {
        provider: "mock",
        fallbackPolicy: "none",
        snippetType: "php-validator",
        language: "php",
        instruction: "Create a minimal PHP validator function.",
        useContext: false
      }
    });
    checks.push({ name: "Snippet Forge bridge run", ok: snippet.ok && snippet.json.ok, detail: snippet.json.outputPath || "" });

    const receiptsList = await requestJson(started.baseUrl, "/api/receipts/list?limit=5");
    checks.push({ name: "Receipt list endpoint", ok: receiptsList.ok && Array.isArray(receiptsList.json.receipts), detail: `${receiptsList.json.receipts?.length || 0} receipts` });

    const bridgeReceiptPath = path.join(RECEIPTS_DIR, `bridge-health-test-${stamp()}.md`);
    await writeMarkdown(bridgeReceiptPath, [
      "# Bridge Health Test Receipt",
      "",
      `Timestamp: ${new Date().toISOString()}`,
      `Base URL: ${started.baseUrl}`,
      ...checks.slice(0, 4).map((check) => `- ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail || ""}`)
    ]);
    receipts.bridgeHealth = bridgeReceiptPath;

    const surfaceReceiptPath = path.join(RECEIPTS_DIR, `desktop-surface-spec-test-${stamp()}.md`);
    await writeMarkdown(surfaceReceiptPath, [
      "# Desktop SurfaceSpec Test Receipt",
      "",
      `Timestamp: ${new Date().toISOString()}`,
      `Status: ${surface.ok && surface.json.ok ? "passed" : "failed"}`,
      `Output: ${surface.json.outputPath || "none"}`,
      `Receipt: ${surface.json.receiptPath || "none"}`
    ]);
    receipts.desktopSurfaceSpec = surfaceReceiptPath;

    const chatReceiptPath = path.join(RECEIPTS_DIR, `desktop-chat-context-test-${stamp()}.md`);
    await writeMarkdown(chatReceiptPath, [
      "# Desktop Chat Context Test Receipt",
      "",
      `Timestamp: ${new Date().toISOString()}`,
      `Status: ${chat.ok && chat.json.ok ? "passed" : "failed"}`,
      `Output: ${chat.json.outputPath || "none"}`,
      `Receipt: ${chat.json.receiptPath || "none"}`,
      `Retrieved cards: ${chat.json.retrievedContextCards?.length || 0}`
    ]);
    receipts.desktopChatContext = chatReceiptPath;

    const reports = await writeBridgeReports({ baseUrl: started.baseUrl, checks, receipts });
    return {
      ok: checks.every((check) => check.ok),
      baseUrl: started.baseUrl,
      checks,
      receipts,
      reports
    };
  } finally {
    await closeServer(started.server);
  }
}

async function main() {
  const args = parseArgs();
  if (args.check) {
    const result = await runBridgeCheck({ port: args.port });
    process.stdout.write(`${safeJson(result)}\n`);
    process.exit(result.ok ? 0 : 1);
  }
  const started = await startBridgeServer({ port: args.port });
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    terminalSessionManager.cleanupAll("bridge_process_exit");
    if (station) await station.then(host=>host.close()).catch(()=>{process.exitCode=1});
    started.server.close(() => process.exit(process.exitCode||0));
    setTimeout(() => process.exit(0), 750).unref();
  };
  // Native launchers can exit without delivering a JS shutdown event.
  // Only a child created by the desktop observes that parent's lifetime.
  const owner = Number(process.env.MICROFORGE_PARENT_PID);
  if (Number.isSafeInteger(owner) && owner > 1) {
    setInterval(() => {
      if (process.ppid !== owner) shutdown();
    }, 200).unref();
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  process.stdout.write(`${safeJson({
    ok: true,
    message: "MicroForge bridge running",
    host: started.host,
    port: started.port,
    baseUrl: started.baseUrl
  })}\n`);
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  main().catch((error) => {
    process.stderr.write(`${safeJson({ ok: false, error: error.message })}\n`);
    process.exit(1);
  });
}
