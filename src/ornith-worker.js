import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson, sanitizeText } from "./providers/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, "..");

export const ORNITH_BASE_MODEL = "ornith:9b";
export const ORNITH_WORKER_MODEL = "ornith-microforge:v2";
export const ORNITH_MODELFILE = "models/ornith-microforge/Modelfile.v2";

const REPORT_PATH = path.join(PROJECT_ROOT, "reports", "ORNITH_MICROFORGE_WORKER_REPORT.md");
const AUDIT_DIR = path.join(PROJECT_ROOT, "audit", "ornith-microforge");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function ensureDirs() {
  await Promise.all([
    fs.mkdir(path.dirname(REPORT_PATH), { recursive: true }),
    fs.mkdir(AUDIT_DIR, { recursive: true }),
    fs.mkdir(RECEIPTS_DIR, { recursive: true })
  ]);
}

function execFileAsync(command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      cwd: PROJECT_ROOT,
      timeout: options.timeoutMs || 60000,
      env: { ...process.env, ...(options.env || {}) },
      maxBuffer: 1024 * 1024 * 8
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        stdout: sanitizeText(stdout || ""),
        stderr: sanitizeText(stderr || ""),
        error: error ? sanitizeText(error.message || stderr || String(error)) : null
      });
    });
  });
}

async function ollamaTags() {
  const result = await fetchJson("http://localhost:11434/api/tags", {}, 2500);
  const modelDetails = Array.isArray(result.data?.models)
    ? result.data.models.map((item) => ({
        name: item?.name || item?.model,
        size: item?.size || 0,
        digest: item?.digest || null,
        family: item?.details?.family || null,
        parameterSize: item?.details?.parameter_size || null,
        quantization: item?.details?.quantization_level || null,
        capabilities: item?.capabilities || []
      })).filter((item) => item.name)
    : [];
  return {
    ok: Boolean(result.ok),
    status: result.status,
    error: result.ok ? null : sanitizeText(result.error || result.text || `HTTP ${result.status}`),
    models: modelDetails.map((item) => item.name),
    modelDetails
  };
}

async function ollamaShow(model) {
  return execFileAsync("ollama", ["show", model], { timeoutMs: 60000 });
}

function modelDetail(tags, model) {
  return tags.modelDetails.find((item) => item.name === model) || null;
}

function markdownCode(value, language = "text") {
  return ["```" + language, sanitizeText(value || "").trim() || "none", "```"];
}

async function writeReport({ inventory = null, build = null, test = null } = {}) {
  await ensureDirs();
  const lines = [
    "# Ornith MicroForge Worker Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Role",
    "",
    "- FactForge Qwen remains the warm local context analyst.",
    "- Ornith MicroForge is the deliberate local coding worker.",
    "- Best modes: Snippet Forge, validator creation, test fixtures, schema helpers, code explanations, and small patch plans.",
    "- Not always warm by default; it requires explicit Ornith live/heavy enablement.",
    "",
    "## Model Targets",
    "",
    `- Base model: ${ORNITH_BASE_MODEL}`,
    `- Hardened worker model: ${ORNITH_WORKER_MODEL}`,
    `- Modelfile: ${ORNITH_MODELFILE}`,
    "- Context target: 8192 tokens",
    "- Runtime posture: FlashAttention/q8 KV when Ollama server is configured for it; parallel local generations stay at 1.",
    "- Keep-alive target for live Ornith runs: 30m, not forever.",
    "",
    inventory ? "## Inventory" : null,
    inventory ? `- Ollama reachable: ${inventory.ollama.ok ? "yes" : "no"}` : null,
    inventory ? `- Base installed: ${inventory.baseInstalled ? "yes" : "no"}` : null,
    inventory ? `- Hardened worker installed: ${inventory.workerInstalled ? "yes" : "no"}` : null,
    inventory?.baseDetail ? `- Base digest: ${inventory.baseDetail.digest || "unknown"}` : null,
    inventory?.workerDetail ? `- Worker digest: ${inventory.workerDetail.digest || "unknown"}` : null,
    inventory?.baseShow?.stdout ? "" : null,
    inventory?.baseShow?.stdout ? "### `ollama show ornith:9b`" : null,
    ...(inventory?.baseShow?.stdout ? markdownCode(inventory.baseShow.stdout) : []),
    inventory?.workerShow?.stdout ? "### `ollama show ornith-microforge:v2`" : null,
    ...(inventory?.workerShow?.stdout ? markdownCode(inventory.workerShow.stdout) : []),
    build ? "## Build" : null,
    build ? `- Build command passed: ${build.ok ? "yes" : "no"}` : null,
    build?.stdout ? "" : null,
    ...(build?.stdout ? markdownCode(build.stdout) : []),
    build?.stderr ? "### Build stderr" : null,
    ...(build?.stderr ? markdownCode(build.stderr) : []),
    test ? "## Live 8K Test" : null,
    test ? `- Ran live test: ${test.ran ? "yes" : "no"}` : null,
    test ? `- Passed: ${test.ok ? "yes" : "no"}` : null,
    test?.provider ? `- Provider: ${test.provider}` : null,
    test?.model ? `- Model: ${test.model}` : null,
    test?.outputPath ? `- Output: ${test.outputPath}` : null,
    test?.receiptPath ? `- Receipt: ${test.receiptPath}` : null,
    test?.error ? `- Error: ${sanitizeText(test.error)}` : null
  ].filter((line) => line !== null);
  await fs.writeFile(REPORT_PATH, `${lines.join("\n")}\n`, "utf8");
  return REPORT_PATH;
}

async function writeReceipt(name, lines) {
  await ensureDirs();
  const receiptPath = path.join(RECEIPTS_DIR, `${name}-${stamp()}.md`);
  await fs.writeFile(receiptPath, `${lines.join("\n")}\n`, "utf8");
  return receiptPath;
}

export async function inventoryOrnithWorker() {
  await ensureDirs();
  const [tags, baseShow] = await Promise.all([
    ollamaTags(),
    ollamaShow(ORNITH_BASE_MODEL)
  ]);
  const baseInstalled = tags.models.includes(ORNITH_BASE_MODEL);
  const workerInstalled = tags.models.includes(ORNITH_WORKER_MODEL);
  const workerShow = workerInstalled ? await ollamaShow(ORNITH_WORKER_MODEL) : null;
  const result = {
    ok: Boolean(tags.ok && baseInstalled && baseShow.ok),
    ollama: tags,
    baseModel: ORNITH_BASE_MODEL,
    workerModel: ORNITH_WORKER_MODEL,
    modelfile: path.join(PROJECT_ROOT, ORNITH_MODELFILE),
    baseInstalled,
    workerInstalled,
    baseDetail: modelDetail(tags, ORNITH_BASE_MODEL),
    workerDetail: modelDetail(tags, ORNITH_WORKER_MODEL),
    baseShow,
    workerShow,
    reportPath: null,
    receiptPath: null
  };
  result.reportPath = await writeReport({ inventory: result });
  result.receiptPath = await writeReceipt("ornith-microforge-inventory", [
    "# Ornith MicroForge Inventory Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Base model: ${ORNITH_BASE_MODEL}`,
    `Base installed: ${baseInstalled}`,
    `Hardened worker model: ${ORNITH_WORKER_MODEL}`,
    `Hardened worker installed: ${workerInstalled}`,
    `Report: ${result.reportPath}`
  ]);
  return result;
}

export async function buildOrnithWorker() {
  await ensureDirs();
  const inventory = await inventoryOrnithWorker();
  if (!inventory.baseInstalled) {
    return {
      ok: false,
      error: `${ORNITH_BASE_MODEL} is not installed; cannot create ${ORNITH_WORKER_MODEL}.`,
      inventory,
      reportPath: inventory.reportPath
    };
  }
  const modelfilePath = path.join(PROJECT_ROOT, ORNITH_MODELFILE);
  const build = await execFileAsync("ollama", ["create", ORNITH_WORKER_MODEL, "-f", modelfilePath], { timeoutMs: 120000 });
  const postInventory = await inventoryOrnithWorker();
  const result = {
    ok: Boolean(build.ok && postInventory.workerInstalled),
    model: ORNITH_WORKER_MODEL,
    modelfile: modelfilePath,
    build,
    inventory: postInventory,
    reportPath: null,
    receiptPath: null
  };
  result.reportPath = await writeReport({ inventory: postInventory, build });
  result.receiptPath = await writeReceipt("ornith-microforge-build", [
    "# Ornith MicroForge Build Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Model: ${ORNITH_WORKER_MODEL}`,
    `Modelfile: ${modelfilePath}`,
    `Build passed: ${result.ok}`,
    `Report: ${result.reportPath}`
  ]);
  await fs.writeFile(path.join(AUDIT_DIR, "MODELFILE_V2.md"), `${markdownCode(await fs.readFile(modelfilePath, "utf8"), "modelfile").join("\n")}\n`, "utf8");
  return result;
}

export async function writeOrnithWorkerTestReport(testResult) {
  const inventory = await inventoryOrnithWorker();
  const reportPath = await writeReport({ inventory, test: testResult });
  const receiptPath = await writeReceipt("ornith-microforge-8k-test", [
    "# Ornith MicroForge 8K Test Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Ran: ${Boolean(testResult.ran)}`,
    `Passed: ${Boolean(testResult.ok)}`,
    `Provider: ${testResult.provider || "ornith"}`,
    `Model: ${testResult.model || ORNITH_WORKER_MODEL}`,
    `Context target: 8192`,
    `Keep alive: ${process.env.ORNITH_KEEP_ALIVE || "30m"}`,
    `Output: ${testResult.outputPath || "none"}`,
    `Router receipt: ${testResult.receiptPath || "none"}`,
    `Report: ${reportPath}`,
    testResult.error ? `Error: ${sanitizeText(testResult.error)}` : null
  ].filter(Boolean));
  return { reportPath, receiptPath };
}
