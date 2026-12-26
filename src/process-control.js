import { execFile } from "node:child_process";
import { sanitizeText } from "./providers/types.js";

function runPs() {
  return new Promise((resolve) => {
    try { execFile("/bin/ps", ["-U", String(process.getuid()), "-o", "pid,ppid,command"], { timeout: 5000, maxBuffer: 4194304, env:{PATH:"/bin:/usr/bin",LC_ALL:"C"} }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: sanitizeText(stdout),
        stderr: sanitizeText(stderr || error?.message || "")
      });
    }); } catch (error) { resolve({ok:false,stdout:"",stderr:error.code || "restricted"}); }
  });
}

function parsePs(stdout) {
  return String(stdout || "")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
      if (!match) return null;
      return {
        pid: Number(match[1]),
        ppid: Number(match[2]),
        command: match[3]
      };
    })
    .filter(Boolean);
}

function classify(command) {
  if (/^(?:.*\/)?node(?:\s+)(?:.*\/)?src\/bridge-server\.js(?:\s|$)/.test(command)) return "bridge";
  if (/\bnode\s+src\/tui\.js\b|local-micro-worker-router\/src\/tui\.js/.test(command)) return "tui";
  if (/\bnode\s+src\/index\.js\b|local-micro-worker-router\/src\/index\.js/.test(command)) return "cli";
  if (/\bnode\s+src\/apfel-tools\.js\b|local-micro-worker-router\/src\/apfel-tools\.js/.test(command)) return "apfel_helper";
  if (/\bapfel\b.*(?:serve|server)|\bappfoile\b.*(?:serve|server)|\bappfoil\b.*(?:serve|server)/i.test(command)) return "apfel_helper";
  if (/\bnpm\s+run\s+(?:chat|context|inspect|hardening|safety|health|surface)/.test(command)) return "npm_helper";
  return null;
}

export async function listMicroForgeProcesses() {
  const result = await runPs();
  const processes = parsePs(result.stdout)
    .map((process) => ({ ...process, kind: classify(process.command) }))
    .filter((process) => process.kind)
    .map(info => ({...info, command:info.kind}));
  return {
    ok: result.ok,
    diagnosticState: result.ok ? "observed" : "unavailable",
    processes,
    warnings: processes.filter((process) => process.kind === "tui").length > 1
      ? ["Multiple MicroForge TUI processes are running."]
      : []
  };
}

export async function detectOtherTuiProcesses(currentPid = process.pid) {
  const list = await listMicroForgeProcesses();
  return list.processes.filter((process) => process.kind === "tui" && process.pid !== currentPid);
}

function killPid(pid) {
  return new Promise((resolve) => {
    try {
      process.kill(pid, "SIGTERM");
      resolve({ pid, ok: true });
    } catch (error) {
      resolve({ pid, ok: false, error: sanitizeText(error.message) });
    }
  });
}

export async function stopMicroForgeHelperProcesses(options = {}) {
  const list = await listMicroForgeProcesses();
  const currentPid = options.currentPid || process.pid;
  const stopped = [];
  const skipped = [];
  for (const processInfo of list.processes) {
    if (processInfo.ppid !== process.pid) {
      skipped.push({pid:processInfo.pid, reason:"not a direct child"});
      continue;
    }
    if (processInfo.pid === currentPid) {
      skipped.push({ ...processInfo, reason: "current process" });
      continue;
    }
    if (processInfo.kind === "tui" && !options.includeTui) {
      skipped.push({ ...processInfo, reason: "user TUI session preserved" });
      continue;
    }
    if (processInfo.kind === "cli" || processInfo.kind === "npm_helper" || processInfo.kind === "apfel_helper") {
      stopped.push({ ...processInfo, ...(await killPid(processInfo.pid)) });
      continue;
    }
    skipped.push({ ...processInfo, reason: "not a helper" });
  }
  return { ok: list.ok && stopped.every((item) => item.ok), stopped, skipped };
}
