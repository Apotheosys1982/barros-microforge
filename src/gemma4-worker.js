import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectGemma4Surface, GEMMA4_BASE_MODEL, GEMMA4_WORKER_MODEL, GEMMA4_MIN_OLLAMA_VERSION, GEMMA4_MIN_MTP_OLLAMA_VERSION } from "./providers/gemma4.js";
import { fetchJson, sanitizeText } from "./providers/types.js";

export { GEMMA4_BASE_MODEL, GEMMA4_WORKER_MODEL } from "./providers/gemma4.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, "..");

export const GEMMA4_MODELFILE = "models/gemma4-surface-briefing/Modelfile.v1";

const REPORT_PATH = path.join(PROJECT_ROOT, "reports", "GEMMA4_SURFACE_BRIEFING_WORKER_REPORT.md");
const AUDIT_DIR = path.join(PROJECT_ROOT, "audit", "gemma4-surface-briefing");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const OLLAMA_LOG_PATHS = ["/tmp/ollama.launchd.err.log", "/tmp/ollama.launchd.out.log"];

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
      maxBuffer: 1024 * 1024 * 12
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
        families: item?.details?.families || [],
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

async function ollamaVersion() {
  const result = await fetchJson("http://localhost:11434/api/version", {}, 2500);
  return {
    ok: Boolean(result.ok),
    version: result.data?.version || null,
    status: result.status,
    error: result.ok ? null : sanitizeText(result.error || result.text || `HTTP ${result.status}`)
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

function versionAtLeast(version, minimum) {
  const parse = (value) => String(value || "").replace(/^v/i, "").split(".").map((part) => Number.parseInt(part, 10)).filter(Number.isFinite);
  const current = parse(version);
  const target = parse(minimum);
  for (let index = 0; index < Math.max(current.length, target.length); index += 1) {
    const left = current[index] || 0;
    const right = target[index] || 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return true;
}

async function readLogEvidence(sinceIso = null) {
  const evidence = [];
  for (const logPath of OLLAMA_LOG_PATHS) {
    try {
      const text = await fs.readFile(logPath, "utf8");
      const lines = text.split(/\r?\n/).filter((line) => /mtp|speculative|draft|mlx|flash|kv cache|q8/i.test(line));
      evidence.push(...lines.slice(-40).map((line) => `${logPath}: ${line}`));
    } catch {
      // Log files are optional.
    }
  }
  return {
    sinceIso,
    found: evidence.some((line) => /mtp|speculative|draft/i.test(line) && !/no implementations specified|draft:\s*0\.000/i.test(line)),
    evidence
  };
}

async function remoteTagInventory() {
  try {
    const response = await fetch("https://ollama.com/library/gemma4/tags");
    const html = await response.text();
    const tags = [...new Set([...html.matchAll(/gemma4:[A-Za-z0-9_.:-]+/g)].map((match) => match[0]))].sort();
    return {
      ok: response.ok,
      source: "https://ollama.com/library/gemma4/tags",
      selected: GEMMA4_BASE_MODEL,
      practicalCandidates: [
        { tag: "gemma4:e2b-it-qat", size: "4.3GB", context: "128K", reason: "selected practical local Gemma 4 tag for this 8GB Mac" },
        { tag: "gemma4:12b-mlx", size: "7.7GB", context: "256K", reason: "rejected locally: Ollama required 7.1 GiB runtime memory and only 4.8 GiB was available" },
        { tag: "gemma4:e2b-mlx", size: "6.5GB", context: "128K", reason: "not selected; still larger than the QAT tag" },
        { tag: "gemma4:e4b-mlx", size: "8.8GB", context: "128K", reason: "too large for current memory posture" },
        { tag: "gemma4:26b-mlx", size: "18GB", context: "256K", reason: "too large for current disk/RAM posture" },
        { tag: "gemma4:31b-mlx", size: "19GB", context: "256K", reason: "too large for current disk/RAM posture" }
      ],
      tags
    };
  } catch (error) {
    return {
      ok: false,
      source: "https://ollama.com/library/gemma4/tags",
      selected: GEMMA4_BASE_MODEL,
      practicalCandidates: [],
      tags: [],
      error: sanitizeText(error.message || String(error))
    };
  }
}

async function writeReport({ inventory = null, build = null, test = null, comparison = null } = {}) {
  await ensureDirs();
  const lines = [
    "# Gemma 4 SurfaceSpec And Briefing Worker Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Role",
    "",
    "- Gemma 4 SurfaceSpec and Briefing is a deliberate local Gemma worker.",
    "- Primary modes: compiler-ready SurfaceSpecs, briefing page editorial copy, context-card and receipt summaries, and normal chat.",
    "- It is a first-class selectable provider, not an automatic fallback provider.",
    "",
    "## Model Targets",
    "",
    `- Base model: ${GEMMA4_BASE_MODEL}`,
    `- Hardened worker model: ${GEMMA4_WORKER_MODEL}`,
    `- Modelfile: ${GEMMA4_MODELFILE}`,
    "- Context target: 8192 tokens",
    `- Runtime posture: Ollama ${GEMMA4_MIN_OLLAMA_VERSION}+, Flash Attention, q8 KV cache, num_parallel=1.`,
    "- Speculative/MTP decoding is not assumed for the selected QAT tag unless Ollama exposes proof.",
    "- Keep-alive target for Gemma 4 requests: 30m unless overridden.",
    "",
    inventory ? "## Inventory" : null,
    inventory ? `- Ollama reachable: ${inventory.ollama.ok ? "yes" : "no"}` : null,
    inventory ? `- Ollama version: ${inventory.ollamaVersion.version || "unknown"}` : null,
    inventory ? `- Runtime version support: ${inventory.runtimeVersionSupported ? "yes" : "no"}` : null,
    inventory ? `- MTP version support: ${inventory.mtpVersionSupported ? "yes" : "no"}` : null,
    inventory ? `- Base installed: ${inventory.baseInstalled ? "yes" : "no"}` : null,
    inventory ? `- Worker installed: ${inventory.workerInstalled ? "yes" : "no"}` : null,
    inventory ? `- Selected practical tag: ${GEMMA4_BASE_MODEL}` : null,
    inventory?.remote?.practicalCandidates?.length ? "" : null,
    ...(inventory?.remote?.practicalCandidates?.length
      ? [
          "| Remote candidate | Size | Context | Selection note |",
          "| --- | --- | --- | --- |",
          ...inventory.remote.practicalCandidates.map((item) => `| ${item.tag} | ${item.size} | ${item.context} | ${item.reason} |`)
        ]
      : []),
    inventory?.baseDetail ? `- Base digest: ${inventory.baseDetail.digest || "unknown"}` : null,
    inventory?.workerDetail ? `- Worker digest: ${inventory.workerDetail.digest || "unknown"}` : null,
    inventory?.baseShow?.stdout ? `### \`ollama show ${GEMMA4_BASE_MODEL}\`` : null,
    ...(inventory?.baseShow?.stdout ? markdownCode(inventory.baseShow.stdout) : []),
    inventory?.workerShow?.stdout ? "### `ollama show gemma4-surface-briefing:v1`" : null,
    ...(inventory?.workerShow?.stdout ? markdownCode(inventory.workerShow.stdout) : []),
    build ? "## Build" : null,
    build ? `- Build command passed: ${build.ok ? "yes" : "no"}` : null,
    build?.stdout ? "" : null,
    ...(build?.stdout ? markdownCode(build.stdout) : []),
    build?.stderr ? "### Build stderr" : null,
    ...(build?.stderr ? markdownCode(build.stderr) : []),
    test ? "## Live Test" : null,
    test ? `- Ran live test: ${test.ran ? "yes" : "no"}` : null,
    test ? `- Passed: ${test.ok ? "yes" : "no"}` : null,
    test?.provider ? `- Provider: ${test.provider}` : null,
    test?.model ? `- Model: ${test.model}` : null,
    test?.outputPath ? `- Output: ${test.outputPath}` : null,
    test?.receiptPath ? `- Receipt: ${test.receiptPath}` : null,
    test?.mtpEvidence ? `- MTP/speculative proof exposed by Ollama logs: ${test.mtpEvidence.found ? "yes" : "not exposed"}` : null,
    test?.error ? `- Error: ${sanitizeText(test.error)}` : null,
    comparison ? "## Local Worker Comparison" : null,
    ...(comparison?.rows?.length
      ? [
          "| Provider | Status | Model | Output | Receipt | Note |",
          "| --- | --- | --- | --- | --- | --- |",
          ...comparison.rows.map((row) => `| ${row.provider} | ${row.ok ? "passed" : "failed"} | ${row.model || "n/a"} | ${row.outputPath || "none"} | ${row.receiptPath || "none"} | ${sanitizeText(row.note || "")} |`)
        ]
      : [])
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

export async function inventoryGemma4Worker() {
  await ensureDirs();
  const [tags, version, remote, baseShow] = await Promise.all([
    ollamaTags(),
    ollamaVersion(),
    remoteTagInventory(),
    ollamaShow(GEMMA4_BASE_MODEL)
  ]);
  const baseInstalled = tags.models.includes(GEMMA4_BASE_MODEL);
  const workerInstalled = tags.models.includes(GEMMA4_WORKER_MODEL);
  const workerShow = workerInstalled ? await ollamaShow(GEMMA4_WORKER_MODEL) : null;
  const status = await detectGemma4Surface();
  const result = {
    ok: Boolean(tags.ok && version.ok && baseInstalled && versionAtLeast(version.version, GEMMA4_MIN_OLLAMA_VERSION)),
    ollama: tags,
    ollamaVersion: version,
    runtimeVersionSupported: versionAtLeast(version.version, GEMMA4_MIN_OLLAMA_VERSION),
    mtpVersionSupported: versionAtLeast(version.version, GEMMA4_MIN_MTP_OLLAMA_VERSION),
    remote,
    providerStatus: status,
    baseModel: GEMMA4_BASE_MODEL,
    workerModel: GEMMA4_WORKER_MODEL,
    modelfile: path.join(PROJECT_ROOT, GEMMA4_MODELFILE),
    baseInstalled,
    workerInstalled,
    baseDetail: modelDetail(tags, GEMMA4_BASE_MODEL),
    workerDetail: modelDetail(tags, GEMMA4_WORKER_MODEL),
    baseShow,
    workerShow,
    reportPath: null,
    receiptPath: null
  };
  result.reportPath = await writeReport({ inventory: result });
  result.receiptPath = await writeReceipt("gemma4-surface-briefing-inventory", [
    "# Gemma 4 SurfaceSpec And Briefing Inventory Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Ollama version: ${version.version || "unknown"}`,
    `Runtime version support: ${result.runtimeVersionSupported}`,
    `MTP version support: ${result.mtpVersionSupported}`,
    `Base model: ${GEMMA4_BASE_MODEL}`,
    `Base installed: ${baseInstalled}`,
    `Hardened worker model: ${GEMMA4_WORKER_MODEL}`,
    `Hardened worker installed: ${workerInstalled}`,
    `Report: ${result.reportPath}`
  ]);
  return result;
}

export async function buildGemma4Worker() {
  await ensureDirs();
  const inventory = await inventoryGemma4Worker();
  if (!inventory.baseInstalled) {
    return {
      ok: false,
      error: `${GEMMA4_BASE_MODEL} is not installed; cannot create ${GEMMA4_WORKER_MODEL}.`,
      inventory,
      reportPath: inventory.reportPath
    };
  }
  if (!inventory.runtimeVersionSupported) {
    return {
      ok: false,
      error: `Ollama ${inventory.ollamaVersion.version || "unknown"} does not satisfy Gemma 4 minimum ${GEMMA4_MIN_OLLAMA_VERSION}.`,
      inventory,
      reportPath: inventory.reportPath
    };
  }
  const modelfilePath = path.join(PROJECT_ROOT, GEMMA4_MODELFILE);
  const build = await execFileAsync("ollama", ["create", GEMMA4_WORKER_MODEL, "-f", modelfilePath], { timeoutMs: 180000 });
  const postInventory = await inventoryGemma4Worker();
  const result = {
    ok: Boolean(build.ok && postInventory.workerInstalled),
    model: GEMMA4_WORKER_MODEL,
    modelfile: modelfilePath,
    build,
    inventory: postInventory,
    reportPath: null,
    receiptPath: null
  };
  result.reportPath = await writeReport({ inventory: postInventory, build });
  result.receiptPath = await writeReceipt("gemma4-surface-briefing-build", [
    "# Gemma 4 SurfaceSpec And Briefing Build Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Model: ${GEMMA4_WORKER_MODEL}`,
    `Modelfile: ${modelfilePath}`,
    `Build passed: ${result.ok}`,
    `Report: ${result.reportPath}`
  ]);
  await fs.writeFile(path.join(AUDIT_DIR, "MODELFILE_V1.md"), `${markdownCode(await fs.readFile(modelfilePath, "utf8"), "modelfile").join("\n")}\n`, "utf8");
  return result;
}

export async function writeGemma4WorkerTestReport(testResult, comparison = null) {
  const inventory = await inventoryGemma4Worker();
  const reportPath = await writeReport({ inventory, test: testResult, comparison });
  const receiptPath = await writeReceipt("gemma4-surface-briefing-test", [
    "# Gemma 4 SurfaceSpec And Briefing Test Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Ran: ${Boolean(testResult.ran)}`,
    `Passed: ${Boolean(testResult.ok)}`,
    `Provider: ${testResult.provider || "gemma4_surface"}`,
    `Model: ${testResult.model || GEMMA4_WORKER_MODEL}`,
    testResult.outputPath ? `Output: ${testResult.outputPath}` : "Output: none",
    testResult.receiptPath ? `Task receipt: ${testResult.receiptPath}` : "Task receipt: none",
    testResult.mtpEvidence ? `MTP/speculative proof exposed: ${testResult.mtpEvidence.found}` : "MTP/speculative proof exposed: not checked",
    testResult.error ? `Error: ${sanitizeText(testResult.error)}` : "Error: none",
    `Report: ${reportPath}`
  ]);
  return { reportPath, testReceiptPath: receiptPath };
}

export async function collectGemma4MtpEvidence(sinceIso = null) {
  const [status, logs] = await Promise.all([
    detectGemma4Surface(),
    readLogEvidence(sinceIso)
  ]);
  return {
    ok: Boolean(status.ollamaMtpCapable && status.mtpExpected),
    ollamaMtpCapable: status.ollamaMtpCapable,
    mtpExpected: status.mtpExpected,
    model: status.model,
    logs
  };
}
