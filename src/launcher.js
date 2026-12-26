#!/usr/bin/env node

import fs from "node:fs/promises";
import fssync from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import net from "node:net";
import { spawn, execFile } from "node:child_process";
import zlib from "node:zlib";
import { PROJECT_ROOT } from "./router.js";
import { DEFAULT_BRIDGE_PORT } from "./bridge-security.js";
import { cloudSafetyStatus, scanGeneratedFilesForSecrets } from "./safety.js";
import { hardeningHealth } from "./hardening.js";
import { listMicroForgeProcesses } from "./process-control.js";

const DESKTOP_ROOT = path.join(PROJECT_ROOT, "desktop-electrobun");
const APP_BUNDLE = path.join(DESKTOP_ROOT, "build", "dev-macos-arm64", "MicroForge-dev.app");
const APP_EXECUTABLE = path.join(APP_BUNDLE, "Contents", "MacOS", "launcher");
const PACKAGED_GUI_ROOT = path.join(APP_BUNDLE, "Contents", "Resources", "app", "views", "main");
const LAUNCHER_DIR = path.join(PROJECT_ROOT, "launcher");
const RUNTIME_DIR = path.join(PROJECT_ROOT, "runtime");
const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const PID_FILE = path.join(RUNTIME_DIR, "microforge-bridge.pid");
const LOG_FILE = path.join(RUNTIME_DIR, "microforge-launcher.log");
const STATE_FILE = path.join(RUNTIME_DIR, "microforge-launch-state.json");
const LAUNCHER_APP = path.join(DESKTOP_ROOT, "build", "MicroForge Launcher.app");
const FINAL_APP_DIR = path.join(os.homedir(), "Applications");
const FINAL_NATIVE_APP = path.join(FINAL_APP_DIR, "MicroForge.app");
const SYSTEM_APPLICATIONS_APP = "/Applications/MicroForge.app";
const FINAL_SUPPORT_ROOT = path.join(os.homedir(), "Library/Application Support/MicroForge");
const FINAL_PROJECT_ROOT = path.join(FINAL_SUPPORT_ROOT, "project");
const EMBEDDED_APP_NAME = "MicroForge-dev.app";
const ICON_FILE = path.join(DESKTOP_ROOT, "assets", "icon.icns");
const PORT = Number(process.env.MICROFORGE_BRIDGE_PORT || DEFAULT_BRIDGE_PORT);
const BASE_URL = `http://127.0.0.1:${PORT}`;

const REPORT_FILES = {
  desktopLauncher: path.join(REPORTS_DIR, "DESKTOP_LAUNCHER_REPORT.md"),
  launcherHealth: path.join(REPORTS_DIR, "LAUNCHER_HEALTH_REPORT.md"),
  launcherProcess: path.join(REPORTS_DIR, "LAUNCHER_PROCESS_REPORT.md")
};

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function ensureDirs() {
  await Promise.all([
    fs.mkdir(RUNTIME_DIR, { recursive: true }),
    fs.mkdir(REPORTS_DIR, { recursive: true }),
    fs.mkdir(RECEIPTS_DIR, { recursive: true }),
    fs.mkdir(path.join(DESKTOP_ROOT, "assets"), { recursive: true }),
    fs.mkdir(path.join(DESKTOP_ROOT, "build"), { recursive: true })
  ]);
}

async function writeMarkdown(filePath, lines) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

async function appendLog(line) {
  await ensureDirs();
  const safeLine = String(line || "").replace(/(api[_-]?key|secret|token|password)=\S+/gi, "$1=[REDACTED]");
  await fs.appendFile(LOG_FILE, `[${new Date().toISOString()}] ${safeLine}\n`, "utf8");
}

function exec(command, args = [], options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      cwd: options.cwd || PROJECT_ROOT,
      timeout: options.timeout || 120000,
      env: {
        ...process.env,
      MICROFORGE_STRICT_PORT: "1",
        CLOUD_COMPLETION_ALLOW: process.env.CLOUD_COMPLETION_ALLOW || "0",
        GEMMA4_SURFACE_ENABLE_LIVE: process.env.GEMMA4_SURFACE_ENABLE_LIVE || "false",
        GEMMA4_SURFACE_KEEP_ALIVE: process.env.GEMMA4_SURFACE_KEEP_ALIVE || "30m",
        ORNITH_ENABLE_LIVE: process.env.ORNITH_ENABLE_LIVE || "false",
        ORNITH_ALLOW_HEAVY: process.env.ORNITH_ALLOW_HEAVY || "0",
        ...(options.env || {})
      }
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        command: [command, ...args].join(" "),
        stdout: String(stdout || "").trim(),
        stderr: String(stderr || error?.message || "").trim(),
        code: error?.code || 0
      });
    });
  });
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}

async function writeState(state) {
  await ensureDirs();
  await fs.writeFile(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function bridgeHealth() {
  try {
    const response = await fetch(`${BASE_URL}/api/ready`, { signal: AbortSignal.timeout(2500) });
    const json = await response.json();
    return { ok: response.ok && json.ok === true && json.service === "microforge-bridge" && json.projectRoot === PROJECT_ROOT, status: response.status, json };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

async function rendererAssetCheck() {
  try {
    const [htmlResponse, jsResponse, chatResponse] = await Promise.all([
      fetch(`${BASE_URL}/app/index.html`, { signal: AbortSignal.timeout(2500) }),
      fetch(`${BASE_URL}/app/main.js`, { signal: AbortSignal.timeout(2500) }),
      fetch(`${BASE_URL}/app/components/ChatPanel.js`, { signal: AbortSignal.timeout(2500) })
    ]);
    const [html, js, chat] = await Promise.all([
      htmlResponse.text(),
      jsResponse.text(),
      chatResponse.text()
    ]);
    const htmlOk = htmlResponse.ok && html.includes('<div id="app"></div>') && html.includes("./main.js");
    const jsOk = jsResponse.ok && js.includes("renderChatPanel") && js.includes("renderSidebar");
    const bundledChatOk = jsResponse.ok && js.includes("Ask MicroForge") && js.includes("universal-composer");
    const moduleChatOk = chatResponse.ok && chat.includes("Ask MicroForge") && chat.includes("universal-composer");
    return {
      ok: Boolean(htmlOk && jsOk && (bundledChatOk || moduleChatOk)),
      htmlStatus: htmlResponse.status,
      jsStatus: jsResponse.status,
      chatStatus: chatResponse.status,
      htmlBytes: html.length,
      jsBytes: js.length,
      chatBytes: chat.length,
      rendererMode: moduleChatOk ? "module" : bundledChatOk ? "bundled" : "unknown"
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1200);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

async function pidCommand(pid) {
  const result = await exec("ps", ["-p", String(pid), "-o", "command="], { timeout: 5000 });
  return result.ok ? result.stdout : "";
}

async function processAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForBridge(timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const health = await bridgeHealth();
    if (health.ok) return health;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return bridgeHealth();
}

async function ensureAppBundle() {
  if (await fileExists(APP_BUNDLE)) {
    return { ok: true, built: false, appBundle: APP_BUNDLE };
  }
  await appendLog("App bundle missing; running npm run desktop:build:local");
  const result = await exec("npm", ["run", "desktop:build:local"], { timeout: 180000 });
  return {
    ok: result.ok && await fileExists(APP_BUNDLE),
    built: result.ok,
    appBundle: APP_BUNDLE,
    build: result
  };
}

async function startBridgeIfNeeded() {
  await ensureDirs();
  const healthy = await bridgeHealth();
  if (healthy.ok) {
    return { ok: true, reused: true, owned: false, health: healthy };
  }

  if (await portOpen(PORT)) {
    return {
      ok: false,
      reused: false,
      owned: false,
      error: `Port ${PORT} is occupied by a non-MicroForge or unhealthy service. It was not killed.`
    };
  }

  const out = fssync.openSync(LOG_FILE, "a");
  const child = spawn(process.execPath, ["src/bridge-server.js", "--port", String(PORT)], {
    cwd: PROJECT_ROOT,
    detached: true,
    stdio: ["ignore", out, out],
    env: {
      ...process.env,
      MICROFORGE_STRICT_PORT: "1",
      CLOUD_COMPLETION_ALLOW: process.env.CLOUD_COMPLETION_ALLOW || "0",
      GEMMA4_SURFACE_ENABLE_LIVE: process.env.GEMMA4_SURFACE_ENABLE_LIVE || "false",
      GEMMA4_SURFACE_KEEP_ALIVE: process.env.GEMMA4_SURFACE_KEEP_ALIVE || "30m",
      ORNITH_ENABLE_LIVE: process.env.ORNITH_ENABLE_LIVE || "false",
      ORNITH_ALLOW_HEAVY: process.env.ORNITH_ALLOW_HEAVY || "0",
      MICROFORGE_BRIDGE_PORT: String(PORT),
      MICROFORGE_GUI_ROOT: PACKAGED_GUI_ROOT
    }
  });
  fssync.closeSync(out);
  child.unref();
  const health = await waitForBridge();
  if (!health.ok) {
    if (child.exitCode === null) child.kill("SIGTERM");
    return { ok: false, owned: true, pid: child.pid, error: `Bridge did not pass health check: ${health.error || health.status || "unknown"}` };
  }
  await fs.writeFile(PID_FILE, `${child.pid}\n`, "utf8");
  await writeState({
    bridge: { owned: true, reused: false, pid: child.pid, port: PORT, baseUrl: BASE_URL, startedAt: new Date().toISOString() },
    appBundle: APP_BUNDLE,
    launcherApp: LAUNCHER_APP
  });
  await appendLog(`Started owned bridge pid=${child.pid} port=${PORT}`);

  return { ok: true, reused: false, owned: true, pid: child.pid, health };
}

async function openApp(options = {}) {
  const app = await ensureAppBundle();
  if (!app.ok) {
    return { ok: false, error: "Electrobun app bundle is missing and could not be built.", app };
  }
  const command = options.wait ? APP_EXECUTABLE : "open";
  const args = options.wait ? [] : ["--env", "MICROFORGE_PROJECT_ROOT=" + PROJECT_ROOT, "--env", "MICROFORGE_BRIDGE_PORT=" + PORT, APP_BUNDLE];
  const result = await exec(command, args, {
    cwd: PROJECT_ROOT,
    timeout: options.wait ? 86400000 : 15000,
    env: {
      MICROFORGE_BRIDGE_URL: BASE_URL,
      MICROFORGE_BRIDGE_PORT: String(PORT),
      MICROFORGE_PROJECT_ROOT: PROJECT_ROOT
    }
  });
  return { ok: result.ok, appBundle: APP_BUNDLE, executable: APP_EXECUTABLE, wait: Boolean(options.wait), open: result };
}

async function stopOwnedBridge() {
  await ensureDirs();
  const state = await readState();
  let pidText = "";
  try {
    pidText = (await fs.readFile(PID_FILE, "utf8")).trim();
  } catch {
    pidText = "";
  }
  const pid = Number(pidText || state.bridge?.pid || 0);
  if (!pid || !state.bridge?.owned) {
    return { ok: true, stopped: false, reason: "No launcher-owned bridge recorded." };
  }
  if (!(await processAlive(pid))) {
    await fs.rm(PID_FILE, { force: true });
    await writeState({ ...state, bridge: { ...state.bridge, owned: false, stoppedAt: new Date().toISOString(), missingOnStop: true } });
    return { ok: true, stopped: false, reason: "Launcher-owned bridge process was already gone.", pid };
  }
  const command = await pidCommand(pid);
  const current = await bridgeHealth();
  if (!current.ok || current.json.pid !== pid || !/src\/bridge-server\.js/.test(command)) {
    return { ok: false, stopped: false, pid, reason: "Recorded PID no longer looks like MicroForge bridge. Refusing to stop it.", command };
  }
  process.kill(pid, "SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (await processAlive(pid)) {
    process.kill(pid, "SIGKILL");
  }
  await fs.rm(PID_FILE, { force: true });
  await writeState({ ...state, bridge: { ...state.bridge, owned: false, stoppedAt: new Date().toISOString() } });
  await appendLog(`Stopped owned bridge pid=${pid}`);
  return { ok: true, stopped: true, pid, command };
}

async function launcherOpen(options = {}) {
  await ensureDirs();
  const bridge = await startBridgeIfNeeded();
  if (!bridge.ok) {
    await writeOpenReceipt({ ok: false, bridge });
    await writeLauncherReports({ openResult: { ok: false, bridge } });
    return { ok: false, bridge };
  }
  const app = await openApp({ wait: options.wait });
  const result = { ok: Boolean(app.ok), bridge, app, baseUrl: BASE_URL, appBundle: APP_BUNDLE };
  await writeOpenReceipt(result);
  await writeLauncherReports({ openResult: result });
  if ((options.wait || !app.ok) && bridge.owned) {
    result.stop = await stopOwnedBridge();
    await writeLauncherReports({ openResult: result });
  }
  return result;
}

async function launcherHealth() {
  await ensureDirs();
  const bridgeStart = await startBridgeIfNeeded();
  const bridge = bridgeStart.ok
    ? await bridgeHealth()
    : { ok: false, error: bridgeStart.error || "Bridge could not be started or reused." };
  const [core, processes, secretScan] = await Promise.all([
    hardeningHealth(),
    listMicroForgeProcesses(),
    scanGeneratedFilesForSecrets()
  ]);
  const cloud = cloudSafetyStatus();
  const state = await readState();
  const ornithAvailable = core.providers?.ornith?.canRun === true;
  const result = {
    ok: Boolean(bridgeStart.ok && bridge.ok && core.ok && secretScan.ok && cloud.autoFallbackCloudCompletionAllowed === false),
    bridge: {
      ok: bridge.ok,
      baseUrl: BASE_URL,
      status: bridge.status || null,
      error: bridge.error || null,
      startedForHealth: Boolean(bridgeStart.owned),
      reused: Boolean(bridgeStart.reused),
      ownership: bridgeStart.owned ? "launcher-owned" : bridgeStart.reused ? "reused" : "none"
    },
    providers: core.providers,
    context: core.context,
    cloud,
    ornithAvailable,
    secretScan: { ok: secretScan.ok, scannedFiles: secretScan.scannedFiles, findings: secretScan.findings.length },
    processes,
    state
  };
  if (bridgeStart.owned) {
    result.cleanup = await stopOwnedBridge();
  }
  await writeHealthReceipt(result);
  await writeLauncherReports({ healthResult: result });
  return result;
}

async function launcherFinderTest(options = {}) {
  await ensureDirs();
  const targetApp = options.system ? SYSTEM_APPLICATIONS_APP : FINAL_NATIVE_APP;
  const openResult = await exec("open", [targetApp], { timeout: 15000 });
  const health = await waitForBridge(15000);
  const renderer = health.ok ? await rendererAssetCheck() : { ok: false, skipped: true };
  const result = {
    ok: Boolean(openResult.ok && health.ok && renderer.ok),
    targetApp,
    finalNativeApp: FINAL_NATIVE_APP,
    systemApplicationsApp: SYSTEM_APPLICATIONS_APP,
    finalProjectRoot: FINAL_PROJECT_ROOT,
    embeddedElectrobunApp: path.join(targetApp, "Contents", "Resources", EMBEDDED_APP_NAME),
    open: openResult,
    bridge: {
      ok: health.ok,
      baseUrl: BASE_URL,
      status: health.status || null,
      error: health.error || null,
      cloudAutoFallback: health.json?.cloud?.autoFallbackCloudCompletionAllowed,
      ornithCanRun: health.json?.providers?.ornith?.canRun,
      apfelCanRun: health.json?.providers?.apfel?.canRun,
      contextOk: health.json?.context?.ok
    },
    renderer,
    closeRequested: Boolean(options.close)
  };
  await writeFinderTestReceipt(result);
  await writeLauncherReports({ finderTestResult: result });
  if (options.close) {
    result.close = await closeInstalledNativeApp();
    await writeLauncherReports({ finderTestResult: result });
  }
  return result;
}

async function closeInstalledNativeApp() {
  const patterns = [
    path.join(FINAL_NATIVE_APP, "Contents", "Resources", EMBEDDED_APP_NAME, "Contents", "MacOS"),
    path.join(SYSTEM_APPLICATIONS_APP, "Contents", "Resources", EMBEDDED_APP_NAME, "Contents", "MacOS"),
    path.join(FINAL_SUPPORT_ROOT, "project", "src", "bridge-server.js")
  ];
  const results = [];
  for (const pattern of patterns) {
    results.push(await exec("pkill", ["-TERM", "-f", pattern], { timeout: 10000 }));
  }
  return { ok: true, patterns, results };
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makeIconPng(size) {
  const bytes = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    bytes[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = rowStart + 1 + x * 4;
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const inMark = (
        (x > size * 0.28 && x < size * 0.72 && Math.abs(y - size * 0.28) < size * 0.035) ||
        (x > size * 0.28 && x < size * 0.72 && Math.abs(y - size * 0.72) < size * 0.035) ||
        (y > size * 0.28 && y < size * 0.72 && Math.abs(x - size * 0.28) < size * 0.035) ||
        (y > size * 0.28 && y < size * 0.72 && Math.abs(x - size * 0.72) < size * 0.035) ||
        (Math.abs((x - y) - size * 0.16) < size * 0.025 && x > size * 0.45 && y > size * 0.25 && x < size * 0.75 && y < size * 0.62)
      );
      const inBg = edge > size * 0.08;
      bytes[offset] = inMark ? 85 : 13;
      bytes[offset + 1] = inMark ? 228 : 20;
      bytes[offset + 2] = inMark ? 164 : 26;
      bytes[offset + 3] = inBg ? 255 : Math.max(0, Math.min(255, edge * 12));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(bytes);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

async function buildIcon() {
  const iconset = path.join(DESKTOP_ROOT, "assets", "MicroForge.iconset");
  const sourcePng = path.join(DESKTOP_ROOT, "assets", "microforge-silicon-chip-icon.png");
  await fs.rm(iconset, { recursive: true, force: true });
  await fs.mkdir(iconset, { recursive: true });
  const sizes = [
    [16, "icon_16x16.png"],
    [32, "icon_16x16@2x.png"],
    [32, "icon_32x32.png"],
    [64, "icon_32x32@2x.png"],
    [128, "icon_128x128.png"],
    [256, "icon_128x128@2x.png"],
    [256, "icon_256x256.png"],
    [512, "icon_256x256@2x.png"],
    [512, "icon_512x512.png"],
    [1024, "icon_512x512@2x.png"]
  ];
  const useSourcePng = await fileExists(sourcePng);
  for (const [size, fileName] of sizes) {
    const outputPath = path.join(iconset, fileName);
    if (useSourcePng) {
      const resize = await exec("sips", ["-z", String(size), String(size), sourcePng, "--out", outputPath], { timeout: 30000 });
      if (!resize.ok) {
        await fs.rm(iconset, { recursive: true, force: true });
        return { ok: false, icon: ICON_FILE, sourcePng, result: resize };
      }
    } else {
      await fs.writeFile(outputPath, makeIconPng(size));
    }
  }
  const result = await exec("iconutil", ["-c", "icns", iconset, "-o", ICON_FILE], { timeout: 30000 });
  await fs.rm(iconset, { recursive: true, force: true });
  return { ok: result.ok && await fileExists(ICON_FILE), icon: ICON_FILE, sourcePng: useSourcePng ? sourcePng : null, result };
}

async function writeNativeLauncherBundle() {
  const contentsDir = path.join(LAUNCHER_APP, "Contents");
  const macosDir = path.join(contentsDir, "MacOS");
  const resourcesDir = path.join(contentsDir, "Resources");
  const executable = path.join(macosDir, "MicroForgeLauncher");
  const plist = path.join(contentsDir, "Info.plist");
  const source = path.join(LAUNCHER_DIR, "microforge_launcher.c");
  const embeddedApp = path.join(resourcesDir, EMBEDDED_APP_NAME);

  await fs.rm(LAUNCHER_APP, { recursive: true, force: true });
  await fs.mkdir(macosDir, { recursive: true });
  await fs.mkdir(resourcesDir, { recursive: true });
  await fs.copyFile(ICON_FILE, path.join(resourcesDir, "icon.icns"));
  await fs.rm(embeddedApp, { recursive: true, force: true });
  await fs.cp(APP_BUNDLE, embeddedApp, { recursive: true, preserveTimestamps: true });
  await patchEmbeddedAppName(embeddedApp);
  await fs.writeFile(path.join(contentsDir, "PkgInfo"), "APPL????", "utf8");
  await fs.writeFile(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>MicroForge Launcher</string>
  <key>CFBundleExecutable</key>
  <string>MicroForgeLauncher</string>
  <key>CFBundleIconFile</key>
  <string>icon</string>
  <key>CFBundleIdentifier</key>
  <string>local.microforge.launcher</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>MicroForge Launcher</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1</string>
  <key>CFBundleVersion</key>
  <string>1</string>
</dict>
</plist>
`, "utf8");

  let compile = await exec("clang", [source, "-Os", "-o", executable], { timeout: 30000 });
  if (!compile.ok) {
    compile = await exec("xcrun", ["clang", source, "-Os", "-o", executable], { timeout: 30000 });
  }
  if (compile.ok) await fs.chmod(executable, 0o755);
  return {
    ok: Boolean(compile.ok && await fileExists(executable)),
    appBundle: LAUNCHER_APP,
    executable,
    embeddedApp,
    plist,
    compile
  };
}

async function patchEmbeddedAppName(embeddedApp) {
  const plist = path.join(embeddedApp, "Contents", "Info.plist");
  if (!(await fileExists(plist))) return { ok: false, skipped: true };
  const commands = [
    ["Set", ":CFBundleName", "MicroForge"],
    ["Set", ":CFBundleDisplayName", "MicroForge"]
  ];
  const results = [];
  for (const [verb, key, value] of commands) {
    let result = await exec("/usr/libexec/PlistBuddy", ["-c", `${verb} ${key} ${value}`, plist], { timeout: 10000 });
    if (!result.ok && verb === "Set") {
      result = await exec("/usr/libexec/PlistBuddy", ["-c", `Add ${key} string ${value}`, plist], { timeout: 10000 });
    }
    results.push(result);
  }
  return { ok: results.every((result) => result.ok), plist, results };
}

async function buildLauncherApp() {
  await ensureDirs();
  const app = await ensureAppBundle();
  const icon = await buildIcon();
  const nativeLauncher = icon.ok ? await writeNativeLauncherBundle() : { ok: false, error: "Icon build failed before native launcher bundle write." };
  const build = {
    ok: Boolean(app.ok && icon.ok && nativeLauncher.ok && await fileExists(LAUNCHER_APP)),
    app,
    icon,
    nativeLauncher,
    launcherApp: LAUNCHER_APP
  };
  await writeBuildReceipt(build);
  await writeLauncherReports({ buildResult: build });
  return build;
}

async function installLocal() {
  if (process.env.MICROFORGE_EXPLICIT_INSTALL !== "1") throw new Error("Installation is separate from launch. Use a reviewed installation profile.");
  if ([FINAL_NATIVE_APP, SYSTEM_APPLICATIONS_APP, FINAL_PROJECT_ROOT].some(f => fssync.existsSync(f))) {
    throw new Error("Refusing to replace an existing installation.");
  }
  const built = await buildLauncherApp();
  let copy = { ok: false, skipped: true };
  let systemCopy = { ok: false, skipped: true };
  let runtimeProject = { ok: false, skipped: true };
  let quarantine = { ok: false, skipped: true };
  let codesign = { ok: false, skipped: true };
  if (built.ok) {
    await fs.mkdir(FINAL_APP_DIR, { recursive: true });
    await fs.cp(LAUNCHER_APP, FINAL_NATIVE_APP, { recursive: true, force:false, errorOnExist:true, preserveTimestamps: true });
    copy = { ok: await fileExists(FINAL_NATIVE_APP), source: LAUNCHER_APP, destination: FINAL_NATIVE_APP };
    systemCopy = await copyToSystemApplications();
    runtimeProject = await syncRuntimeProject();
    quarantine = await exec("xattr", ["-dr", "com.apple.quarantine", FINAL_NATIVE_APP], { timeout: 30000 });
    if (systemCopy.ok) {
      systemCopy.quarantine = await exec("xattr", ["-dr", "com.apple.quarantine", SYSTEM_APPLICATIONS_APP], { timeout: 30000 });
    }
    codesign = await exec("codesign", ["--force", "--deep", "--sign", "-", FINAL_NATIVE_APP], { timeout: 60000 });
    if (systemCopy.ok) {
      systemCopy.codesign = await exec("codesign", ["--force", "--deep", "--sign", "-", SYSTEM_APPLICATIONS_APP], { timeout: 60000 });
    }
  }
  const result = {
    ok: Boolean(built.ok && copy.ok && runtimeProject.ok),
    built,
    copy,
    systemCopy,
    runtimeProject,
    quarantine,
    codesign,
    launcherApp: LAUNCHER_APP,
    finalNativeApp: FINAL_NATIVE_APP,
    systemApplicationsApp: SYSTEM_APPLICATIONS_APP,
    finalProjectRoot: FINAL_PROJECT_ROOT,
    embeddedElectrobunApp: path.join(FINAL_NATIVE_APP, "Contents", "Resources", EMBEDDED_APP_NAME),
    finderNativeLaunchStatus: "ready_for_finder_test",
    requiredManualPermission: "none expected after self-contained install; only grant Full Disk Access if Finder test still blocks",
    confirmedFallback: path.join(LAUNCHER_DIR, "MicroForge.command")
  };
  await writeInstallReceipt(result);
  await writeLauncherReports({ installResult: result });
  return {
    ...result,
    launcherApp: LAUNCHER_APP,
    desktopCopy: null,
    message: "Installed native launcher to the stable user app path with an embedded Electrobun app and Application Support runtime project."
  };
}

async function syncRuntimeProject() {
  const entries = [
    "package.json",
    "package-lock.json",
    "README.md",
    ".env.example",
    "src",
    "application-layer",
    "config",
    "models",
    "schemas",
    "AGENTS.md",
    "tools",
    "desktop-electrobun/app",
    "desktop-electrobun/src",
    "desktop-electrobun/electrobun.config.ts",
    "video-briefing-pages/compiler",
    "video-briefing-pages/microforge-local-ai-operator-layer",
    "audit/embedded-terminal-implementation",
    "docs",
    "examples",
    "templates",
    "node_modules"
  ];
  await fs.mkdir(FINAL_SUPPORT_ROOT, { recursive: true });
  await fs.mkdir(FINAL_PROJECT_ROOT);
  const copied = [];
  for (const entry of entries) {
    const source = path.join(PROJECT_ROOT, entry);
    if (!(await fileExists(source))) continue;
    const destination = path.join(FINAL_PROJECT_ROOT, entry);
    await fs.cp(source, destination, { recursive: true, preserveTimestamps: true });
    copied.push(entry);
  }
  await Promise.all([
    fs.mkdir(path.join(FINAL_PROJECT_ROOT, "runtime"), { recursive: true }),
    fs.mkdir(path.join(FINAL_PROJECT_ROOT, "scratch", "outputs"), { recursive: true }),
    fs.mkdir(path.join(FINAL_PROJECT_ROOT, "receipts"), { recursive: true }),
    fs.mkdir(path.join(FINAL_PROJECT_ROOT, "reports"), { recursive: true })
  ]);
  return {
    ok: await fileExists(path.join(FINAL_PROJECT_ROOT, "src", "bridge-server.js")),
    finalProjectRoot: FINAL_PROJECT_ROOT,
    copied
  };
}

async function copyToSystemApplications() {
  try {
    await fs.cp(LAUNCHER_APP, SYSTEM_APPLICATIONS_APP, { recursive: true, force:false, errorOnExist:true, preserveTimestamps: true });
    return {
      ok: await fileExists(SYSTEM_APPLICATIONS_APP),
      source: LAUNCHER_APP,
      destination: SYSTEM_APPLICATIONS_APP
    };
  } catch (error) {
    return {
      ok: false,
      source: LAUNCHER_APP,
      destination: SYSTEM_APPLICATIONS_APP,
      error: error.message
    };
  }
}

async function writeBuildReceipt(result) {
  const receiptPath = path.join(RECEIPTS_DIR, `desktop-launcher-build-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Desktop Launcher Build Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    `Launcher app: ${LAUNCHER_APP}`,
    `Electrobun app bundle: ${APP_BUNDLE}`,
    `Icon: ${ICON_FILE}`,
    `Bridge port: ${PORT}`,
    "Cloud completion enabled: no",
    "Ornith explicit selection enabled: yes"
  ]);
  result.receiptPath = receiptPath;
}

async function writeOpenReceipt(result) {
  const receiptPath = path.join(RECEIPTS_DIR, `desktop-launcher-open-test-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Desktop Launcher Open Test Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    `Bridge: ${result.bridge?.ok ? "healthy" : result.bridge?.error || "failed"}`,
    `Bridge ownership: ${result.bridge?.owned ? "launcher-owned" : result.bridge?.reused ? "reused" : "none"}`,
    `App bundle: ${APP_BUNDLE}`,
    `Base URL: ${BASE_URL}`
  ]);
  result.receiptPath = receiptPath;
}

async function writeHealthReceipt(result) {
  const receiptPath = path.join(RECEIPTS_DIR, `desktop-launcher-health-test-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Desktop Launcher Health Test Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    `Bridge: ${result.bridge.ok ? "healthy" : result.bridge.error || "failed"}`,
    `Bridge ownership: ${result.bridge.ownership}`,
    `Bridge started for health: ${result.bridge.startedForHealth ? "yes" : "no"}`,
    `Bridge cleanup: ${result.cleanup?.stopped ? "stopped owned bridge" : result.cleanup?.reason || "not needed"}`,
    `Cloud completion blocked: ${result.cloud.autoFallbackCloudCompletionAllowed === false ? "yes" : "no"}`,
    `Ornith available for explicit selection: ${result.ornithAvailable ? "yes" : "no"}`,
    `Secret scan findings: ${result.secretScan.findings}`,
    `Context cards: ${result.context?.cardCount ?? "unknown"}`
  ]);
  result.receiptPath = receiptPath;
}

async function writeFinderTestReceipt(result) {
  const receiptPath = path.join(RECEIPTS_DIR, `desktop-launcher-finder-test-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Desktop Launcher Finder Test Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    `Target app: ${result.targetApp}`,
    `Final native app path: ${FINAL_NATIVE_APP}`,
    `Finder Applications app path: ${SYSTEM_APPLICATIONS_APP}`,
    `Final runtime project root: ${FINAL_PROJECT_ROOT}`,
    `Embedded Electrobun app: ${result.embeddedElectrobunApp}`,
    `Bridge: ${result.bridge.ok ? "healthy" : result.bridge.error || "failed"}`,
    `Apfel can run: ${result.bridge.apfelCanRun}`,
    `Ornith can run: ${result.bridge.ornithCanRun}`,
    `Cloud auto fallback: ${result.bridge.cloudAutoFallback}`,
    `Context healthy: ${result.bridge.contextOk}`,
    `Renderer assets: ${result.renderer?.ok ? "served" : result.renderer?.error || "failed"}`,
    `Renderer index bytes: ${result.renderer?.htmlBytes ?? "unknown"}`,
    `Renderer script bytes: ${result.renderer?.jsBytes ?? "unknown"}`
  ]);
  result.receiptPath = receiptPath;
}

async function writeInstallReceipt(result) {
  const receiptPath = path.join(RECEIPTS_DIR, `desktop-launcher-install-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Desktop Launcher Install Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    `Source app: ${LAUNCHER_APP}`,
    `Final native app path: ${FINAL_NATIVE_APP}`,
    `Finder Applications app path: ${SYSTEM_APPLICATIONS_APP}`,
    `Embedded Electrobun app: ${result.embeddedElectrobunApp}`,
    `Final runtime project root: ${result.finalProjectRoot}`,
    `Copied: ${result.copy?.ok ? "yes" : "no"}`,
    `Copied to /Applications: ${result.systemCopy?.ok ? "yes" : `no${result.systemCopy?.error ? ` (${result.systemCopy.error})` : ""}`}`,
    `Runtime project copied: ${result.runtimeProject?.ok ? "yes" : "no"}`,
    `Quarantine removal: ${result.quarantine?.ok ? "passed" : "best-effort or not needed"}`,
    `Ad-hoc signing: ${result.codesign?.ok ? "passed" : "best-effort or not needed"}`,
    `Finder native launch status: ${result.finderNativeLaunchStatus}`,
    `User permission required: ${result.requiredManualPermission}`,
    `Confirmed working fallback: ${result.confirmedFallback}`
  ]);
  result.receiptPath = receiptPath;
}

async function writeLauncherReports(details = {}) {
  const state = await readState();
  const processes = await listMicroForgeProcesses();
  await writeMarkdown(REPORT_FILES.desktopLauncher, [
    "# Desktop Launcher Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Launcher app: ${LAUNCHER_APP}`,
    `Final native app path: ${FINAL_NATIVE_APP}`,
    `Finder Applications app path: ${SYSTEM_APPLICATIONS_APP}`,
    `Final runtime project root: ${FINAL_PROJECT_ROOT}`,
    `Embedded Electrobun app: ${path.join(FINAL_NATIVE_APP, "Contents", "Resources", EMBEDDED_APP_NAME)}`,
    `Electrobun app: ${APP_BUNDLE}`,
    `Electrobun executable: ${APP_EXECUTABLE}`,
    `Bridge URL: ${BASE_URL}`,
    `Runtime PID file: ${PID_FILE}`,
    `Runtime state file: ${STATE_FILE}`,
    `Runtime log file: ${LOG_FILE}`,
    "",
    "## Gates",
    "",
    `- Existing MicroForge project detected: ${(await fileExists(path.join(PROJECT_ROOT, "src", "router.js"))) ? "passed" : "failed"}`,
    `- Existing Electrobun app bundle detected or built: ${(await fileExists(APP_BUNDLE)) ? "passed" : "failed"}`,
    `- Launcher app created: ${(await fileExists(LAUNCHER_APP)) ? "passed" : "pending"}`,
    `- Final native app installed: ${(await fileExists(FINAL_NATIVE_APP)) ? "installed" : "pending"}`,
    `- Finder Applications app installed: ${(await fileExists(SYSTEM_APPLICATIONS_APP)) ? "installed" : "pending"}`,
    `- Final runtime project installed: ${(await fileExists(path.join(FINAL_PROJECT_ROOT, "src", "bridge-server.js"))) ? "installed" : "pending"}`,
    `- Embedded Electrobun app installed: ${(await fileExists(path.join(FINAL_NATIVE_APP, "Contents", "Resources", EMBEDDED_APP_NAME))) ? "installed" : "pending"}`,
    "- Bridge bind policy: 127.0.0.1 only",
    "- Cloud completion enabled by launcher: no",
    "- Ornith 9B enabled by launcher: no",
    "",
    "## Double-Click App Status",
    "",
    `- Final native app path: ${FINAL_NATIVE_APP}`,
    `- Finder Applications app path: ${SYSTEM_APPLICATIONS_APP}`,
    `- Final runtime project root: ${FINAL_PROJECT_ROOT}`,
    details.finderTestResult?.ok ? "- Finder native launch status: passed." : "- Finder native launch status: ready for test after self-contained install.",
    "- No Full Disk Access should be required for normal launch because app code and writable runtime moved out of `~/Documents`.",
    "- If Finder still blocks, then grant Full Disk Access to the final native app path above and rerun the Finder/open test.",
    `- Confirmed working fallback: ${path.join(LAUNCHER_DIR, "MicroForge.command")}`,
    "",
    "## Last Operation",
    "",
    "```json",
    JSON.stringify(details, null, 2),
    "```"
  ]);
  await writeMarkdown(REPORT_FILES.launcherProcess, [
    "# Launcher Process Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Launcher State",
    "",
    "```json",
    JSON.stringify(state, null, 2),
    "```",
    "",
    "## MicroForge Processes",
    "",
    ...(processes.processes.length ? processes.processes.map((item) => `- ${item.pid} ${item.kind}: ${item.command}`) : ["No MicroForge processes detected."])
  ]);
  if (details.healthResult) {
    await writeMarkdown(REPORT_FILES.launcherHealth, [
      "# Launcher Health Report",
      "",
      `Generated: ${new Date().toISOString()}`,
      "",
      `Bridge healthy: ${details.healthResult.bridge.ok ? "yes" : "no"}`,
      `Core healthy: ${details.healthResult.ok ? "yes" : "no"}`,
      `Cloud completion blocked by default: ${details.healthResult.cloud.autoFallbackCloudCompletionAllowed === false ? "yes" : "no"}`,
      `Ornith available for explicit selection: ${details.healthResult.ornithAvailable ? "yes" : "no"}`,
      `Secret scan findings: ${details.healthResult.secretScan.findings}`,
      `Context cards: ${details.healthResult.context?.cardCount ?? "unknown"}`
    ]);
  }
}

async function main() {
  const command = process.argv[2] || "health";
  const wait = process.argv.includes("--wait");
  let result;
  if (command === "build") result = await buildLauncherApp();
  else if (command === "open") result = await launcherOpen({ wait });
  else if (command === "health") result = await launcherHealth();
  else if (command === "finder-test") result = await launcherFinderTest({ close: process.argv.includes("--close"), system: process.argv.includes("--system") });
  else if (command === "stop") {
    result = await stopOwnedBridge();
    await writeLauncherReports({ stopResult: result });
  } else if (command === "install-local") result = await installLocal();
  else throw new Error(`Unknown launcher command: ${command}`);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  process.exit(result.ok ? 0 : 1);
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  main().catch(async (error) => {
    await appendLog(`ERROR ${error.message}`);
    process.stderr.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
    process.exit(1);
  });
}
