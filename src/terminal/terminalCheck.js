import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { randomInt, randomUUID } from "node:crypto";
import { DEFAULT_TERMINAL_CWD, buildTerminalEnvironment } from "./shellEnvironment.js";
import { promisify } from "node:util";
import { WebSocket } from "ws";
import { DEFAULT_BRIDGE_PORT } from "../bridge-security.js";
import { startBridgeServer } from "../bridge-server.js";
import { terminalSessionManager } from "./terminalSessionManager.js";

const execFileAsync = promisify(execFile);
const PROJECT_ROOT = DEFAULT_TERMINAL_CWD;

async function commandPath(command) {
  try {
    const { stdout } = await execFileAsync("/bin/zsh", ["-fc", `command -v ${command}`], { timeout: 5000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(baseUrl, endpoint, options = {}) {
  const response = await fetch(`${baseUrl}${endpoint}`, options);
  const text = await response.text();
  return JSON.parse(text);
}

function openTerminalSocket(wsUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const timeout = setTimeout(() => reject(new Error("Terminal WebSocket open timed out.")), 5000);
    socket.once("open", () => {
      clearTimeout(timeout);
      resolve(socket);
    });
    socket.once("error", reject);
  });
}

function socketMessage(socket, predicate, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off("message", onMessage);
      reject(new Error("Timed out waiting for terminal WebSocket message."));
    }, timeoutMs);
    const onMessage = (raw) => {
      const message = JSON.parse(raw.toString("utf8"));
      if (predicate(message)) {
        clearTimeout(timeout);
        socket.off("message", onMessage);
        resolve(message);
      }
    };
    socket.on("message", onMessage);
  });
}

export function verifyTerminalProof(output, file, nonce, input) {
  const value = String(input + 37);
  return file === value + "\n" && output.split(/\r?\n/).some(line => line.trim() === nonce + "=" + value);
}

async function runBridgeTerminalSmoke(baseUrl) {
  const token = await fetchJson(baseUrl, "/api/terminal/token");
  const socket = await openTerminalSocket(token.wsUrl);
  const nonce = randomUUID();
  const input = randomInt(100000, 999999);
  const name = ".mf-probe-" + nonce;
  const file = PROJECT_ROOT + "/" + name;
  let output = "";
  try {
    socket.on("message", raw => {
      const m = JSON.parse(raw.toString());
      if (m.type === "session.output") output = (output + m.data).slice(-65536);
    });
    const created = socketMessage(socket, m => m.type === "session.created");
    socket.send(JSON.stringify({type:"session.create",cwd:PROJECT_ROOT,cols:120,rows:32,name:"Smoke"}));
    const {sessionId} = (await created).session;
    const send = data => socket.send(JSON.stringify({type:"session.input",sessionId,data}));
    send("sleep 5\r");
    await wait(350);
    socket.send(JSON.stringify({type:"session.interrupt",sessionId}));
    await wait(350);
    send("printf '\\033[32mansi-green\\033[0m\\n'; pwd; printf '%s\\n' $(( " + input + " + 37 )) > " + name +
      "; printf '\\n%s=%s\\n' " + nonce + " \"$(cat " + name + ")\"\r");
    let proof = false;
    for (let attempt=0; attempt<70 && !proof; attempt++) {
      await wait(50);
      proof = verifyTerminalProof(output, await fs.readFile(file,"utf8").catch(() => ""), nonce, input);
    }
    const helpers = {};
    for (const [command,args,required] of [
      ["zsh",["--version"],true],["git",["--version"],true],["npm",["--version"],true],
      ["node",["--version"],true],["python3",["--version"],true],["php",["--version"],false],
      ["pi",["--help"],false],["ollama",["list"],false],["codex",["--version"],false],
      ["webmnem-surface",["doctor","--json"],false]
    ]) {
      // Optional integrations are actively probed only when the operator requests them.
      const found = await commandPath(command);
      let state = found ? "available" : "unavailable";
      if (found && (required || process.env.MICROFORGE_PROBE_OPTIONAL === "1")) {
        try {
          await execFileAsync(found,args,{timeout:5000,cwd:PROJECT_ROOT,env:buildTerminalEnvironment()});
          state = "executed";
        } catch { state = "failed"; }
      }
      helpers[command] = {required,state};
    }
    const closed = socketMessage(socket, m => m.type === "session.closed");
    socket.send(JSON.stringify({type:"session.close",sessionId}));
    await closed;
    return {ok:proof && Object.values(helpers).every(h => !h.required || h.state === "executed"),
      sessionId, proof, helpers};
  } finally {
    socket.close();
    await fs.rm(file,{force:true});
  }
}

export async function terminalCheck() {
  const commands = {};
  for (const command of ["zsh", "pi", "ollama", "codex", "git", "npm", "node", "python3", "php"]) {
    commands[command] = await commandPath(command);
  }
  return {
    ok: Boolean(commands.zsh && commands.git && commands.npm && commands.node && commands.python3),
    ptyPackage: "@lydell/node-pty",
    defaultShell: "/bin/zsh -l -f",
    defaultCwd: DEFAULT_TERMINAL_CWD,
    commands,
    sessions: terminalSessionManager.listSessions()
  };
}

export async function terminalSessions() {
  return {
    ok: true,
    sessions: terminalSessionManager.listSessions()
  };
}

export async function terminalCleanup() {
  return terminalSessionManager.cleanupAll("terminal_cleanup_command");
}

export async function terminalSmoke(options = {}) {
  const started = await startBridgeServer({ port: options.port || DEFAULT_BRIDGE_PORT });
  try {
    const bridgeStatus = await fetchJson(started.baseUrl, "/api/terminal/status");
    const smoke = await runBridgeTerminalSmoke(started.baseUrl);
    return {
      ok: Boolean(bridgeStatus.ok && smoke.ok),
      baseUrl: started.baseUrl,
      bridgeStatus,
      smoke
    };
  } finally {
    terminalSessionManager.cleanupAll("terminal_smoke_complete");
    await new Promise((resolve) => started.server.close(resolve));
  }
}
