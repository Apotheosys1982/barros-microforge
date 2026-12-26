#!/usr/bin/env node

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_BRIDGE_PORT } from "./bridge-security.js";
import { PROJECT_ROOT } from "./router.js";

const DESKTOP_ROOT = path.join(PROJECT_ROOT, "desktop-electrobun");

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function bridgeAlive(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ready`);
    const json = await response.json();
    return response.ok && json.ok === true && json.service === "microforge-bridge" && json.projectRoot === PROJECT_ROOT;
  } catch {
    return false;
  }
}

async function waitForBridge(port, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await bridgeAlive(port)) return true;
    await wait(250);
  }
  return false;
}

function spawnLogged(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd || PROJECT_ROOT,
    stdio: options.stdio || "inherit",
    env: { ...process.env, ...(options.env || {}) }
  });
  return child;
}

function stopChild(child) {
  if (!child || child.killed) return;
  try {
    child.kill("SIGTERM");
  } catch {
    // process already gone
  }
}

async function runDev() {
  const port = Number(process.env.MICROFORGE_BRIDGE_PORT || DEFAULT_BRIDGE_PORT);
  let bridgeChild = null;
  if (!(await bridgeAlive(port))) {
    bridgeChild = spawnLogged(process.execPath, ["src/bridge-server.js", "--port", String(port)], {
      cwd: PROJECT_ROOT,
      env: { MICROFORGE_STRICT_PORT:"1" },
      stdio: ["ignore", "pipe", "pipe"]
    });
    bridgeChild.stdout.on("data", (chunk) => process.stdout.write(chunk));
    bridgeChild.stderr.on("data", (chunk) => process.stderr.write(chunk));
    const ready = await waitForBridge(port);
    if (!ready) {
      stopChild(bridgeChild);
      throw new Error(`MicroForge bridge did not become ready on 127.0.0.1:${port}.`);
    }
  }

  const desktopChild = spawnLogged("bun", ["run", "dev"], {
    cwd: DESKTOP_ROOT,
    env: {
      MICROFORGE_BRIDGE_PORT: String(port),
      MICROFORGE_BRIDGE_URL: `http://127.0.0.1:${port}`,
      MICROFORGE_PROJECT_ROOT: PROJECT_ROOT
    }
  });

  const cleanup = () => {
    stopChild(desktopChild);
    stopChild(bridgeChild);
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  return new Promise((resolve) => {
    desktopChild.on("exit", (code) => {
      cleanup();
      resolve(code ?? 1);
    });
  });
}

async function runBuild() {
  const child = spawnLogged("bun", ["run", "build:local"], {
    cwd: DESKTOP_ROOT,
    env: {
      MICROFORGE_BRIDGE_URL: `http://127.0.0.1:${process.env.MICROFORGE_BRIDGE_PORT || DEFAULT_BRIDGE_PORT}`,
      MICROFORGE_PROJECT_ROOT: PROJECT_ROOT
    }
  });
  return new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));
}

async function main() {
  const mode = process.argv[2] || "dev";
  if (mode === "dev") process.exit(await runDev());
  if (mode === "build") process.exit(await runBuild());
  throw new Error(`Unknown desktop runner mode: ${mode}`);
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] || "")) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  });
}
