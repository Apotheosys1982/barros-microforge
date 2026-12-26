import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT, REPORT_FILES, validateOutputFile } from "./router.js";
import { fetchJson, sanitizeText } from "./providers/types.js";

const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const OUTPUTS_DIR = path.join(PROJECT_ROOT, "scratch", "outputs");
const REVIEW_DIR = path.join(PROJECT_ROOT, "scratch", "review");
const APFEL_MODEL = "apple-foundationmodel";
const DEFAULT_PORT = 11434;
const FALLBACK_PORT = 11435;

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function now() {
  return new Date().toISOString();
}

async function ensureDirs() {
  await Promise.all([REPORTS_DIR, RECEIPTS_DIR, OUTPUTS_DIR, REVIEW_DIR].map((dir) => fs.mkdir(dir, { recursive: true })));
}

function execFileCapture(command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: options.timeoutMs || 30000 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        stdout: sanitizeText(stdout),
        stderr: sanitizeText(stderr),
        error: error ? sanitizeText(error.message) : null
      });
    });
  });
}

function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

function shellCapture(command, options = {}) {
  return new Promise((resolve) => {
    const child = spawn("/bin/zsh", ["-lc", command], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGTERM");
      resolve({
        ok: false,
        code: null,
        stdout: sanitizeText(stdout),
        stderr: sanitizeText(stderr),
        error: `Command timed out after ${options.timeoutMs || 30000}ms`
      });
    }, options.timeoutMs || 30000);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, code: null, stdout: sanitizeText(stdout), stderr: sanitizeText(stderr), error: sanitizeText(error.message) });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout: sanitizeText(stdout), stderr: sanitizeText(stderr), error: code === 0 ? null : `Command exited with code ${code}` });
    });
    child.stdin.end();
  });
}

function stripFences(value) {
  const text = String(value || "").trim();
  const match = text.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  return match ? match[1].trim() : text;
}

function unwrapApfelJson(value) {
  try {
    const parsed = JSON.parse(String(value || "").trim());
    if (typeof parsed.content === "string") return parsed.content;
  } catch {
    // Plain output is fine.
  }
  return value;
}

function cleanJsonArtifact(value) {
  return stripFences(unwrapApfelJson(value));
}

async function writeMarkdown(filePath, lines) {
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

async function checkEndpoint(port) {
  const baseUrl = `http://localhost:${port}/v1`;
  const models = await fetchJson(`${baseUrl}/models`, {}, 2000);
  const modelIds = Array.isArray(models.data?.data)
    ? models.data.data.map((item) => item?.id).filter(Boolean)
    : [];
  return {
    baseUrl,
    ok: Boolean(models.ok && modelIds.includes(APFEL_MODEL)),
    active: Boolean(models.ok),
    models: modelIds,
    error: models.ok ? null : models.error || models.text || `HTTP ${models.status}`
  };
}

async function waitForEndpoint(port, timeoutMs = 10000) {
  const startedAt = Date.now();
  let last = null;
  while (Date.now() - startedAt < timeoutMs) {
    last = await checkEndpoint(port);
    if (last.ok) return last;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return last || { ok: false, baseUrl: `http://localhost:${port}/v1`, error: "Timed out waiting for Apfel server." };
}

async function chatCompletion(baseUrl, prompt) {
  const result = await fetchJson(
    `${baseUrl}/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: APFEL_MODEL,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        max_tokens: 120,
        response_format: { type: "json_object" }
      })
    },
    20000
  );
  const output = result.data?.choices?.[0]?.message?.content || "";
  return {
    ok: Boolean(result.ok && output),
    output,
    error: result.ok ? null : result.error || result.text || `HTTP ${result.status}`
  };
}

async function runCliSmoke(apfelPath) {
  const version = await execFileCapture(apfelPath, ["--version"]);
  const quotedPath = shellQuote(apfelPath);
  const plain = await shellCapture(`${quotedPath} --max-tokens 20 ${shellQuote("Reply with only OK")}`, { timeoutMs: 45000 });
  const schemaPath = path.join(REVIEW_DIR, `apfel-cli-smoke-schema-${stamp()}.json`);
  await fs.writeFile(schemaPath, JSON.stringify({
    type: "object",
    required: ["status"],
    properties: {
      status: { type: "string" }
    }
  }, null, 2) + "\n", "utf8");
  const jsonRaw = await shellCapture(`${quotedPath} --schema ${shellQuote(schemaPath)} --max-tokens 80 ${shellQuote("Return status ok")}`, { timeoutMs: 45000 });
  const cleaned = cleanJsonArtifact(jsonRaw.stdout);
  const rawPath = path.join(REVIEW_DIR, `apfel-cli-smoke-test-${stamp()}.raw.txt`);
  const outputPath = path.join(OUTPUTS_DIR, `apfel-cli-smoke-test-${stamp()}.json`);
  await fs.writeFile(rawPath, jsonRaw.stdout.trim() + "\n", "utf8");
  await fs.writeFile(outputPath, cleaned.trim() + "\n", "utf8");
  const validation = await validateOutputFile(outputPath, "json-schema-fragment");
  const receiptPath = path.join(RECEIPTS_DIR, `apfel-cli-smoke-test-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Apfel CLI Smoke Test Receipt",
    "",
    `Timestamp: ${now()}`,
    `Apfel path: ${apfelPath}`,
    `Version: ${version.stdout.trim() || version.stderr.trim() || "unknown"}`,
    `Plain OK test: ${plain.ok && plain.stdout.trim() === "OK" ? "passed" : "failed"}`,
    `JSON validation: ${validation.status}`,
    `Raw output: ${rawPath}`,
    `Clean output: ${outputPath}`,
    "",
    "No secrets printed."
  ]);
  return { ok: Boolean(version.ok && plain.ok && plain.stdout.trim() === "OK" && validation.ok), version, plain, jsonRawPath: rawPath, outputPath, validation, receiptPath };
}

async function runServerSmoke(apfelPath) {
  const defaultCheck = await checkEndpoint(DEFAULT_PORT);
  let port = DEFAULT_PORT;
  let child = null;
  let startedByTest = false;
  let endpoint = defaultCheck;

  if (!defaultCheck.ok) {
    port = FALLBACK_PORT;
    child = spawn(apfelPath, ["--serve", "--port", String(port), "--host", "127.0.0.1"], {
      stdio: ["ignore", "pipe", "pipe"]
    });
    startedByTest = true;
    endpoint = await waitForEndpoint(port, 12000);
  }

  let chat = { ok: false, output: "", error: endpoint.error || "Apfel server endpoint unavailable." };
  let outputPath = null;
  let validation = null;
  if (endpoint.ok) {
    chat = await chatCompletion(endpoint.baseUrl, "Return JSON only: {\"status\":\"ok\"}");
    const cleaned = cleanJsonArtifact(chat.output);
    outputPath = path.join(OUTPUTS_DIR, `apfel-server-smoke-test-${stamp()}.json`);
    await fs.writeFile(outputPath, cleaned.trim() + "\n", "utf8");
    validation = await validateOutputFile(outputPath, "json-schema-fragment");
  }

  if (child) {
    child.kill("SIGTERM");
  }

  const receiptPath = path.join(RECEIPTS_DIR, `apfel-server-smoke-test-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Apfel Server Smoke Test Receipt",
    "",
    `Timestamp: ${now()}`,
    `Default port checked: ${DEFAULT_PORT}`,
    `Server port used: ${port}`,
    `Started by test: ${startedByTest}`,
    `Endpoint: ${endpoint.baseUrl}`,
    `Endpoint verified as Apfel: ${endpoint.ok}`,
    `Models: ${(endpoint.models || []).join(", ") || "none"}`,
    `Chat completion: ${chat.ok ? "passed" : "failed"}`,
    `Validation: ${validation?.status || "not_run"}`,
    outputPath ? `Output: ${outputPath}` : "Output: none",
    endpoint.error ? `Endpoint error: ${sanitizeText(endpoint.error)}` : "",
    chat.error ? `Chat error: ${sanitizeText(chat.error)}` : "",
    "",
    "No secrets printed."
  ].filter(Boolean));
  return { ok: Boolean(endpoint.ok && chat.ok && validation?.ok), endpoint, chat, outputPath, validation, receiptPath, startedByTest, port };
}

export async function runApfelTests() {
  await ensureDirs();
  const hardware = await execFileCapture("uname", ["-m"], { timeoutMs: 5000 });
  const os = await execFileCapture("sw_vers", [], { timeoutMs: 5000 });
  const apfelPathResult = await execFileCapture("/bin/zsh", ["-lc", "command -v apfel"], { timeoutMs: 5000 });
  const apfelPath = apfelPathResult.stdout.trim();
  const brewList = await execFileCapture("/bin/zsh", ["-lc", "brew list --versions apfel"], { timeoutMs: 10000 });
  const installReport = [
    "# Apfel Install Report",
    "",
    `Generated: ${now()}`,
    "",
    `Hardware: ${hardware.stdout.trim() || "unknown"}`,
    "macOS:",
    "```text",
    os.stdout.trim(),
    "```",
    `Apfel command: ${apfelPath || "missing"}`,
    `Homebrew package: ${brewList.stdout.trim() || "not listed"}`,
    "Install path used: Homebrew (`brew install apfel`) completed before this report.",
    "Apple Intelligence availability: inferred from successful Apfel CLI smoke when passed; no stable public CLI preference was used."
  ];
  await writeMarkdown(REPORT_FILES.apfelInstall, installReport);

  if (!apfelPath) {
    const serverReport = await writeMarkdown(REPORT_FILES.apfelServer, [
      "# Apfel Server Test Report",
      "",
      `Generated: ${now()}`,
      "",
      "Apfel command is missing; server test not run."
    ]);
    return { ok: false, installReport: REPORT_FILES.apfelInstall, serverReport, error: "apfel command missing" };
  }

  const cli = await runCliSmoke(apfelPath);
  const server = await runServerSmoke(apfelPath);
  await writeMarkdown(REPORT_FILES.apfelServer, [
    "# Apfel Server Test Report",
    "",
    `Generated: ${now()}`,
    "",
    `Default URL: http://localhost:${DEFAULT_PORT}/v1`,
    `Port used for verified server test: ${server.port}`,
    `Started by test: ${server.startedByTest}`,
    `Endpoint verified: ${server.endpoint.ok}`,
    `Server smoke result: ${server.ok ? "passed" : "failed"}`,
    `Server receipt: ${server.receiptPath}`,
    server.outputPath ? `Server output: ${server.outputPath}` : "Server output: none",
    server.endpoint.error ? `Endpoint error: ${sanitizeText(server.endpoint.error)}` : "",
    server.chat.error ? `Chat error: ${sanitizeText(server.chat.error)}` : ""
  ].filter(Boolean));
  return {
    ok: Boolean(cli.ok && server.ok),
    cli,
    server,
    installReport: REPORT_FILES.apfelInstall,
    serverReport: REPORT_FILES.apfelServer
  };
}

export async function serveApfel(options = {}) {
  await ensureDirs();
  const apfelPathResult = await execFileCapture("/bin/zsh", ["-lc", "command -v apfel"], { timeoutMs: 5000 });
  const apfelPath = apfelPathResult.stdout.trim();
  if (!apfelPath) return { ok: false, error: "apfel command missing" };
  const defaultCheck = await checkEndpoint(DEFAULT_PORT);
  const requestedPort = options.port ? Number(options.port) : defaultCheck.ok ? DEFAULT_PORT : FALLBACK_PORT;
  const checkOnly = Boolean(options.check);
  const dry = {
    ok: true,
    command: `${apfelPath} --serve --port ${requestedPort} --host 127.0.0.1`,
    port: requestedPort,
    defaultPortStatus: defaultCheck,
    note: defaultCheck.ok
      ? "Default port is already a verified Apfel server."
      : "Default port is not a verified Apfel server; fallback port selected to avoid conflicts."
  };
  if (checkOnly) return dry;
  await writeMarkdown(REPORT_FILES.apfelServer, [
    "# Apfel Server Test Report",
    "",
    `Generated: ${now()}`,
    "",
    "Starting foreground Apfel server via npm run serve:apfel.",
    `Command: ${dry.command}`
  ]);
  const child = spawn(apfelPath, ["--serve", "--port", String(requestedPort), "--host", "127.0.0.1"], { stdio: "inherit" });
  await new Promise((resolve) => child.on("exit", resolve));
  return { ok: true, exited: true, port: requestedPort };
}
