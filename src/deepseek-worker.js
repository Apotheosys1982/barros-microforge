import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PROJECT_ROOT } from "./router.js";

const execFileAsync = promisify(execFile);
export const DEEPSEEK_WORKER_MODEL = "deepseek-microforge:v1";
export const DEEPSEEK_BASE_MODEL = "deepseek-r1:1.5b";
const MODELFILE = path.join(PROJECT_ROOT, "models", "deepseek-microforge", "Modelfile.v1");
const REPORT = path.join(PROJECT_ROOT, "reports", "DEEPSEEK_MICROFORGE_WORKER_REPORT.md");

async function runOllama(args) {
  try {
    const result = await execFileAsync("ollama", args, { timeout: 300000, maxBuffer: 2 * 1024 * 1024 });
    return { ok: true, stdout: String(result.stdout || ""), stderr: String(result.stderr || "") };
  } catch (error) {
    return { ok: false, stdout: String(error.stdout || ""), stderr: String(error.stderr || ""), error: error.message };
  }
}

export async function inventoryDeepSeekWorker() {
  const [list, show] = await Promise.all([
    runOllama(["list"]),
    runOllama(["show", DEEPSEEK_WORKER_MODEL, "--modelfile"])
  ]);
  const report = [
    "# DeepSeek MicroForge Worker Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `- Base model: ${DEEPSEEK_BASE_MODEL}`,
    `- Worker model: ${DEEPSEEK_WORKER_MODEL}`,
    "- Context target: 8192",
    "- Flash Attention: enabled as Ollama server runtime policy when supported",
    "- KV cache: q8_0 as Ollama server runtime policy when supported",
    "- Parallel requests: 1",
    "- Selection: explicit only; excluded from automatic fallback",
    "",
    "## Ollama List",
    "",
    "```text",
    list.stdout.trim() || list.error || "unavailable",
    "```",
    "",
    "## Worker Modelfile",
    "",
    "```text",
    show.stdout.trim() || show.error || "worker not created yet",
    "```",
    ""
  ].join("\n");
  await fs.mkdir(path.dirname(REPORT), { recursive: true });
  await fs.writeFile(REPORT, report, "utf8");
  return { ok: Boolean(list.ok), baseModel: DEEPSEEK_BASE_MODEL, workerModel: DEEPSEEK_WORKER_MODEL, report, reportPath: REPORT, list, show };
}

export async function buildDeepSeekWorker() {
  const result = await runOllama(["create", DEEPSEEK_WORKER_MODEL, "-f", MODELFILE]);
  const inventory = await inventoryDeepSeekWorker();
  return { ok: result.ok, workerModel: DEEPSEEK_WORKER_MODEL, modelfile: MODELFILE, output: result.stdout.trim(), error: result.ok ? null : result.error || result.stderr, ...inventory };
}
