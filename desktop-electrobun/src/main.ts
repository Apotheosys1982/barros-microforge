import { ApplicationMenu, BrowserWindow } from "electrobun/bun";
import fssync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { bridgeUrlFromEnv, projectRootFromEnv } from "./bridge-client";

// The explicitly prepared Finder build lives in a disposable checkout.
// Use only its own runtime, profile and port even if launch services supplies an environment.
const executableDir = path.dirname(process.execPath);
const previewFile = path.resolve(executableDir, "../Resources/microforge-preview.json");
const preview = fssync.existsSync(previewFile);
if (preview) {
  const { port } = JSON.parse(fssync.readFileSync(previewFile, "utf8"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid evaluation port");
  const root = fssync.realpathSync(path.resolve(executableDir, "../../../../../.."));
  if (!fssync.existsSync(path.join(root, "src/bridge-server.js"))) throw new Error("Keep the preview in its build folder");
  const home = path.join(root, "scratch", "evaluation-home");
  fssync.mkdirSync(path.join(home, "tmp"), { recursive:true, mode:0o700 });
  Object.assign(process.env, {
    HOME:home, TMPDIR:path.join(home,"tmp") + "/", MICROFORGE_PROJECT_ROOT:root,
    MICROFORGE_BRIDGE_URL:"http://127.0.0.1:" + port, MICROFORGE_BRIDGE_PORT:String(port),
    MICROFORGE_APP_HTML:path.resolve(executableDir, "../Resources/app/views/main/index.html"),
    MICROFORGE_MODEL_FREE:"1", CLOUD_COMPLETION_ALLOW:"0", MICROFORGE_STRICT_PORT:"1"
  });
}
const bridgeUrl = bridgeUrlFromEnv();
const projectRoot = projectRootFromEnv();
const encodedBridge = encodeURIComponent(bridgeUrl);
const appBundleRoot = path.join(projectRoot, "desktop-electrobun", "build", "dev-macos-arm64", "MicroForge-dev.app");
const appHtmlPath = Bun.env.MICROFORGE_APP_HTML || path.join(appBundleRoot, "Contents", "Resources", "app", "views", "main", "index.html");
const guiRoot = path.dirname(appHtmlPath);
const stationKey = preview ? crypto.randomUUID() : "";
const appUrl = `${bridgeUrl}/app/index.html?bridge=${encodedBridge}` + (stationKey ? "#" + stationKey : "");
const runtimeDir = path.join(Bun.env.HOME || projectRoot, "Library", "Application Support", "MicroForge", "runtime");
const launcherLog = path.join(runtimeDir, "microforge-launcher.log");
const pidFile = path.join(runtimeDir, "microforge-bridge.pid");
const stateFile = path.join(runtimeDir, "microforge-launch-state.json");
const bridgeScript = path.join(projectRoot, "src", "bridge-server.js");
let ownedBridge: ReturnType<typeof Bun.spawn> | null = null;

function bridgePort() {
  try {
    return new URL(bridgeUrl).port || "38731";
  } catch {
    return Bun.env.MICROFORGE_BRIDGE_PORT || "38731";
  }
}

async function appendLog(message: string) {
  await fs.mkdir(runtimeDir, { recursive: true });
  await fs.appendFile(launcherLog, `[${new Date().toISOString()}] ${message}\n`, "utf8");
}

async function fileExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function resolveNodePath() {
  const candidates = [
    ...(preview ? [] : [Bun.env.MICROFORGE_NODE_PATH, Bun.which("node")]),
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node"
  ].filter(Boolean) as string[];
  for (const candidate of candidates) {
    if (await fileExists(candidate)) return candidate;
  }
  return "node";
}

async function bridgeAlive() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${bridgeUrl}/api/ready`, { signal: controller.signal });
    const json = await response.json();
    return {
      ok: response.ok && json.ok === true && json.service === "microforge-bridge" && json.projectRoot === projectRoot && (!ownedBridge || json.pid === ownedBridge.pid),
      status: response.status,
      error: response.ok && json.ok === true && json.service === "microforge-bridge" && json.projectRoot === projectRoot && (!ownedBridge || json.pid === ownedBridge.pid) ? null : json.error || "Bridge health returned a failure."
    };
  } catch (error) {
    return { ok: false, status: null, error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

async function waitForBridge(timeoutMs = 12000) {
  const started = Date.now();
  let lastFailure = null;
  while (Date.now() - started < timeoutMs) {
    const health = await bridgeAlive();
    if (health.ok) return health;
    lastFailure = health;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return { ...(await bridgeAlive()), lastFailure };
}

function drainBridgeOutput(stream: ReadableStream<Uint8Array> | null, label: string) {
  if (!stream) return;
  (async () => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const output = decoder.decode(value, { stream: true }).trim();
      if (output) await appendLog(`Bridge ${label}: ${output}`);
    }
  })().catch((error) => {
    appendLog(`Bridge ${label} stream error: ${error instanceof Error ? error.message : String(error)}`).catch(() => {});
  });
}

async function writeBridgeState(pid: number) {
  await fs.mkdir(runtimeDir, { recursive: true });
  await fs.writeFile(pidFile, `${pid}\n`, "utf8");
  await fs.writeFile(stateFile, `${JSON.stringify({
    bridge: {
      owned: true,
      owner: "desktop-electrobun",
      reused: false,
      pid,
      port: Number(bridgePort()),
      baseUrl: bridgeUrl,
      startedAt: new Date().toISOString()
    },
    appBundle: "MicroForge-dev.app"
  }, null, 2)}\n`, "utf8");
}

async function ensureBridgeReady() {
  await appendLog(`Desktop checking bridge ${bridgeUrl}`);
  const existing = await bridgeAlive();
  if (preview && existing.ok) throw new Error("Evaluation listener already occupied");
  if (existing.ok) {
    await appendLog(`Desktop reused healthy bridge ${bridgeUrl}`);
    return { ok: true, reused: true };
  }
  await appendLog(`Desktop bridge probe failed: ${existing.error || "unknown"}`);

  const nodePath = await resolveNodePath();
  await appendLog(`Desktop starting bridge with ${nodePath}`);
  try {
    ownedBridge = Bun.spawn([nodePath, bridgeScript, "--port", bridgePort()], {
      cwd: projectRoot,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...(preview ? {
          MF_STATION:stationKey, HOME:process.env.HOME, TMPDIR:process.env.TMPDIR, USER:"evaluation", LANG:"en_US.UTF-8",
          PATH:"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
          MICROFORGE_MODEL_FREE:"1", MICROFORGE_DISABLE_DOCUMENTS_SECRET_DISCOVERY:"1",
          MICROFORGE_DISABLE_EXTERNAL_CONTEXT_FILE_CHECKS:"1",
          LOCAL_MICRO_WORKER_ENV_FILE:path.join(process.env.HOME!, "absent"),
          MICROFORGE_TERMINAL_ROOT:projectRoot
        } : Bun.env),
        MICROFORGE_PROJECT_ROOT: projectRoot,
        MICROFORGE_STRICT_PORT: "1",
        MICROFORGE_PARENT_PID: String(process.pid),
        CLOUD_COMPLETION_ALLOW: Bun.env.CLOUD_COMPLETION_ALLOW || "0",
        GEMMA4_SURFACE_ENABLE_LIVE: preview ? "false" : Bun.env.GEMMA4_SURFACE_ENABLE_LIVE || "false",
        GEMMA4_SURFACE_KEEP_ALIVE: Bun.env.GEMMA4_SURFACE_KEEP_ALIVE || "30m",
        ORNITH_ENABLE_LIVE: preview ? "false" : Bun.env.ORNITH_ENABLE_LIVE || "false",
        ORNITH_ALLOW_HEAVY: preview ? "0" : Bun.env.ORNITH_ALLOW_HEAVY || "0",
        MICROFORGE_BRIDGE_PORT: bridgePort(),
        MICROFORGE_GUI_ROOT: guiRoot
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await appendLog(`Desktop bridge spawn failed: ${message}`);
    return { ok: false, reused: false, error: `Bridge spawn failed: ${message}` };
  }
  drainBridgeOutput(ownedBridge.stdout, "stdout");
  drainBridgeOutput(ownedBridge.stderr, "stderr");

  await appendLog(`Desktop started owned bridge pid=${ownedBridge.pid} port=${bridgePort()}`);

  const ready = await waitForBridge(20000);
  if (!ready.ok) {
    ownedBridge.kill("SIGTERM");
    ownedBridge = null;
    await appendLog(`Desktop bridge startup failed health check: ${ready.error || "unknown"}`);
    return { ok: false, reused: false, error: `Bridge did not become healthy at ${bridgeUrl}: ${ready.error || "unknown"}` };
  }
  await writeBridgeState(ownedBridge.pid);
  return { ok: true, reused: false, pid: ownedBridge.pid };
}

function stopOwnedBridge() {
  if (!ownedBridge) return;
  try {
    ownedBridge.kill("SIGTERM");
    fssync.rmSync(pidFile, { force: true });
    appendLog(`Desktop stopped owned bridge pid=${ownedBridge.pid}`).catch(() => {});
  } catch {
    // Already gone.
  }
  ownedBridge = null;
}

process.on("SIGINT", () => {
  stopOwnedBridge();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stopOwnedBridge();
  process.exit(0);
});
process.on("exit", stopOwnedBridge);

const bridgeStartup = await ensureBridgeReady();
if (!bridgeStartup.ok) {
  console.error(bridgeStartup.error);
  process.exit(1);
}

ApplicationMenu.setApplicationMenu([
  {
    label: "MicroForge",
    submenu: [
      { role: "about" },
      { type: "divider" },
      { role: "hide", accelerator: "Command+H" },
      { role: "hideOthers", accelerator: "Command+Option+H" },
      { role: "showAll" },
      { type: "divider" },
      { role: "quit", accelerator: "Command+Q" }
    ]
  },
  {
    label: "Edit",
    submenu: [
      { role: "undo", accelerator: "Command+Z" },
      { role: "redo", accelerator: "Command+Shift+Z" },
      { type: "divider" },
      { role: "cut", accelerator: "Command+X" },
      { role: "copy", accelerator: "Command+C" },
      { role: "paste", accelerator: "Command+V" },
      { role: "pasteAndMatchStyle", accelerator: "Command+Shift+V" },
      { role: "delete" },
      { type: "divider" },
      { role: "selectAll", accelerator: "Command+A" }
    ]
  },
  {
    label: "Window",
    submenu: [
      { role: "minimize", accelerator: "Command+M" },
      { role: "zoom" },
      { type: "divider" },
      { role: "bringAllToFront" }
    ]
  }
]);

new BrowserWindow({
  title: "MicroForge",
  url: appUrl,
  frame: {
    width: 1320,
    height: 860,
    x: 80,
    y: 80
  },
  styleMask: {
    Resizable: true,
    Miniaturizable: true,
    Closable: true,
    Titled: true,
    FullSizeContentView: true
  },
  titleBarStyle: "hiddenInset"
});

console.log(`MicroForge Electrobun shell started. Bridge: ${bridgeUrl}`);
