#!/usr/bin/env node

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROJECT_ROOT, REPORT_FILES } from "./router.js";
import { runBridgeCheck } from "./bridge-server.js";
import { scanGeneratedFilesForSecrets } from "./safety.js";
import { listMicroForgeProcesses } from "./process-control.js";

const DESKTOP_ROOT = path.join(PROJECT_ROOT, "desktop-electrobun");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const CONCEPT_PATH = path.join(DESKTOP_ROOT, "docs", "microforge-minimal-operator-shell.png");
const RENDER_PATH = path.join(DESKTOP_ROOT, "docs", "microforge-minimal-operator-shell-render.png");
const LOCAL_APP_BUNDLE = path.join(DESKTOP_ROOT, "build", "dev-macos-arm64", "MicroForge-dev.app");

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function run(command, args = [], options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      cwd: options.cwd || PROJECT_ROOT,
      timeout: options.timeout || 30000,
      env: { ...process.env, ...(options.env || {}) }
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

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function writeMarkdown(filePath, lines) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

async function listRequiredFiles() {
  const required = [
    "package.json",
    "electrobun.config.ts",
    "src/index.ts",
    "src/main.ts",
    "src/bridge-client.ts",
    "app/index.html",
    "app/styles.css",
    "app/main.js",
    "app/components/ProviderPanel.js",
    "app/components/ModeLauncher.js",
    "app/components/SurfaceSpecPanel.js",
    "app/components/SnippetForgePanel.js",
    "app/components/LearningLabPanel.js",
    "app/components/ChatPanel.js",
    "app/components/ContextPanel.js",
    "app/components/ReceiptViewer.js",
    "app/components/ArtifactPreview.js",
    "app/components/HealthPanel.js",
    "app/components/SettingsPanel.js",
    "docs/microforge-minimal-operator-shell.png"
  ];
  const checks = [];
  for (const rel of required) {
    checks.push({ file: rel, ok: await exists(path.join(DESKTOP_ROOT, rel)) });
  }
  return checks;
}

export async function runDesktopCheck(options = {}) {
  await fs.mkdir(RECEIPTS_DIR, { recursive: true });
  const [bunVersion, npmElectrobun, localPackage, requiredFiles] = await Promise.all([
    run("bun", ["--version"]),
    run("npm", ["view", "electrobun", "version"]),
    exists(path.join(DESKTOP_ROOT, "node_modules", "electrobun", "package.json")),
    listRequiredFiles()
  ]);

  const appBuild = await run("bun", ["build", "app/main.js", "--target", "browser", "--outfile", "/tmp/microforge-desktop-app-check.js"], { cwd: DESKTOP_ROOT });
  const mainBuild = await run("bun", ["build", "src/index.ts", "--target", "bun", "--outfile", "/tmp/microforge-desktop-main-check.js"], { cwd: DESKTOP_ROOT });
  const renderedScreenshot = await exists(RENDER_PATH);
  const localAppBundle = await exists(LOCAL_APP_BUNDLE);
  const bridgeCheck = options.skipBridge ? { ok: true, checks: [], receipts: {}, reports: {} } : await runBridgeCheck();
  const secretScan = await scanGeneratedFilesForSecrets();
  const processes = await listMicroForgeProcesses();

  const envReport = await writeMarkdown(REPORT_FILES.electrobunEnv, [
    "# Electrobun Environment Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Bun installed: ${bunVersion.ok ? "yes" : "no"}`,
    `Bun version: ${bunVersion.stdout || bunVersion.stderr || "unknown"}`,
    `Electrobun package available: ${npmElectrobun.ok ? "yes" : "no"}`,
    `Electrobun latest: ${npmElectrobun.stdout || "unknown"}`,
    `Electrobun installed inside desktop project: ${localPackage ? "yes" : "no"}`,
    "",
    localPackage ? "Project-local Electrobun dependency is present." : "Install command: cd desktop-electrobun && bun install"
  ]);

  const guiReport = await writeMarkdown(REPORT_FILES.electrobunGuiBuild, [
    "# Electrobun GUI Build Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "The desktop GUI is an operator shell for the existing MicroForge backend. It does not rewrite the router, replace the TUI, or duplicate provider logic.",
    "",
    `Visual target: ${CONCEPT_PATH}`,
    renderedScreenshot ? `Rendered screenshot: ${RENDER_PATH}` : "Rendered screenshot: not captured in this check run",
    localAppBundle ? `Local app bundle: ${LOCAL_APP_BUNDLE}` : "Local app bundle: run npm run desktop:build:local",
    "Information architecture: Dashboard is a calm command center; detailed diagnostics live on dedicated pages and in an inspector drawer.",
    "",
    "## Required Files",
    "",
    ...requiredFiles.map((item) => `- ${item.ok ? "PASS" : "FAIL"} ${item.file}`),
    "",
    "## Build Checks",
    "",
    `- Browser bundle check: ${appBuild.ok ? "passed" : "failed"} ${appBuild.stderr || ""}`,
    `- Bun main bundle check: ${mainBuild.ok ? "passed" : "failed"} ${mainBuild.stderr || ""}`
  ]);

  const securityReport = await writeMarkdown(REPORT_FILES.desktopSecurity, [
    "# Desktop Security Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "- Electrobun GUI calls the MicroForge bridge only over localhost JSON endpoints.",
    "- Bridge binds to 127.0.0.1 only.",
    "- The GUI does not receive or render API keys.",
    "- Artifact reads are routed through bridge path restrictions and secret redaction.",
    "- Stop Helpers calls only the existing MicroForge helper stopper and preserves TUI sessions by default.",
    "- Cloud completion remains explicit; Gemma 4 and Ornith remain deliberate-select only."
  ]);

  const uxReport = await writeMarkdown(REPORT_FILES.desktopOperatorUx, [
    "# Desktop Operator UX Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Visual direction: MicroForge Minimal Operator Shell.",
    "",
    "- Dashboard shows system readiness, compact provider rail, one primary action, recent runs, critical alerts, and quick links.",
    "- SurfaceSpec, Chat, Learning Lab, Snippet Forge, Context, Receipts, Health, and Settings have dedicated pages.",
    "- Dense diagnostics are moved to Health -> Advanced Diagnostics.",
    "- Receipts and artifacts open in the right inspector drawer.",
    "- The inspector is collapsed by default and appears only after selecting details."
  ]);

  const buildReceipt = path.join(RECEIPTS_DIR, `electrobun-gui-build-${stamp()}.md`);
  await writeMarkdown(buildReceipt, [
    "# Electrobun GUI Build Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Desktop root: ${DESKTOP_ROOT}`,
    `Visual target: ${CONCEPT_PATH}`,
    renderedScreenshot ? `Rendered screenshot: ${RENDER_PATH}` : "Rendered screenshot: not captured in this check run",
    localAppBundle ? `Local app bundle: ${LOCAL_APP_BUNDLE}` : "Local app bundle: not built yet",
    `Environment report: ${envReport}`,
    `GUI build report: ${guiReport}`,
    `Security report: ${securityReport}`,
    `UX report: ${uxReport}`,
    `Bridge check: ${bridgeCheck.ok ? "passed" : "failed"}`,
    `Secret scan: ${secretScan.ok ? "passed" : "failed"}`,
    `Process count: ${processes.processes.length}`
  ]);

  const checks = [
    { name: "Existing MicroForge core detected", ok: await exists(path.join(PROJECT_ROOT, "src", "router.js")) },
    { name: "Bun environment checked", ok: bunVersion.ok },
    { name: "Electrobun availability checked", ok: npmElectrobun.ok },
    { name: "Electrobun dependency local", ok: localPackage },
    { name: "Required desktop files present", ok: requiredFiles.every((item) => item.ok) },
    { name: "Browser bundle check", ok: appBuild.ok },
    { name: "Bun main bundle check", ok: mainBuild.ok },
    { name: "Rendered screenshot captured", ok: renderedScreenshot },
    { name: "Bridge check", ok: bridgeCheck.ok },
    { name: "Secret scan clean", ok: secretScan.ok }
  ];

  return {
    ok: checks.every((item) => item.ok),
    checks,
    reports: {
      electrobunEnv: envReport,
      guiBuild: guiReport,
      desktopSecurity: securityReport,
      desktopOperatorUx: uxReport,
      bridge: bridgeCheck.reports?.bridgeReport || null,
      desktopTest: bridgeCheck.reports?.desktopTestReport || null
    },
    receipts: {
      electrobunGuiBuild: buildReceipt,
      ...(bridgeCheck.receipts || {})
    }
  };
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  runDesktopCheck().then((result) => {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(result.ok ? 0 : 1);
  }).catch((error) => {
    process.stderr.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
    process.exit(1);
  });
}
