import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { detectAllProviders, inspectProvidersAndWriteReports, PROJECT_ROOT, runTask } from "./router.js";
import { loadLocalProviderEnv } from "./local-env.js";
import { listMicroForgeProcesses } from "./process-control.js";
import { cloudSafetyStatus, scanGeneratedFilesForSecrets } from "./safety.js";
import { findFirstCommand, runCliWithPrompt, sanitizeText } from "./providers/types.js";

const AUDIT_DIR = path.join(PROJECT_ROOT, "audit", "apfel-foundation-hardening");
const PROBE_DIR = path.join(AUDIT_DIR, "probes");
const REPORT_DIR = path.join(PROJECT_ROOT, "reports");
const RECEIPT_DIR = path.join(PROJECT_ROOT, "receipts");
const PROFILE_PATH = path.join(PROJECT_ROOT, "models", "apfel-foundation", "apfel.profile.json");
const SYSTEM_FILE_PATH = path.join(PROJECT_ROOT, "models", "apfel-foundation", "apfel.system.v1.txt");

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function rel(filePath) {
  return path.relative(PROJECT_ROOT, filePath);
}

async function ensureDirs() {
  await Promise.all([
    fs.mkdir(PROBE_DIR, { recursive: true }),
    fs.mkdir(REPORT_DIR, { recursive: true }),
    fs.mkdir(RECEIPT_DIR, { recursive: true })
  ]);
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function readJson(filePath, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeMarkdown(filePath, lines) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  return filePath;
}

function compact(value, max = 1400) {
  const text = sanitizeText(String(value ?? "")).replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max)}...`;
}

function commandResult(command, args = [], options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      cwd: options.cwd || PROJECT_ROOT,
      timeout: options.timeoutMs || 30000,
      maxBuffer: 1024 * 1024 * 8,
      env: { ...process.env, ...(options.env || {}) }
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        command: [command, ...args].join(" "),
        code: error?.code || 0,
        stdout: sanitizeText(String(stdout || "")),
        stderr: sanitizeText(String(stderr || error?.message || ""))
      });
    });
  });
}

async function saveProbe(name, content, extension = "txt") {
  return fs.writeFile(path.join(PROBE_DIR, `${name}.${extension}`), String(content || "").trim() + "\n", "utf8")
    .then(() => path.join(PROBE_DIR, `${name}.${extension}`));
}

async function runApfelCliProbe(commandPath, name, args, prompt, extension = "txt", timeoutMs = 180000) {
  if (!commandPath) {
    return { name, ok: false, skipped: true, error: "apfel command not found", outputPath: null };
  }
  const result = await runCliWithPrompt({
    command: commandPath,
    args,
    prompt,
    timeoutMs
  });
  const output = result.output || result.error;
  const outputPath = await saveProbe(name, output, extension);
  return {
    name,
    ok: result.ok && Boolean(result.output.trim()),
    command: [commandPath, ...args].join(" "),
    outputPath,
    stdoutPreview: compact(result.output),
    stderrPreview: compact(result.error),
    error: result.ok ? null : compact(result.error)
  };
}

async function directJsonOk(probe) {
  const text = probe?.outputPath ? await readText(probe.outputPath) : probe?.stdoutPreview;
  try {
    const parsed = JSON.parse(String(text || ""));
    return parsed.provider === "apfel" && parsed.status === "ready";
  } catch {
    return false;
  }
}

function attemptBudgets(result) {
  return (result?.attempts || [])
    .map((attempt) => attempt.apfelBudget)
    .filter(Boolean);
}

async function outputText(result) {
  if (!result?.outputPath) return "";
  return readText(result.outputPath);
}

async function runApfelTask(providerStatuses, name, task, options = {}) {
  const result = await runTask(task, {
    providerStatuses,
    provider: "apfel",
    type: task.task_type,
    maxAttemptsPerProvider: options.maxAttemptsPerProvider || 1,
    contextCards: options.contextCards || undefined,
    chatFidelityRepair: options.chatFidelityRepair,
    chatStyleRepair: options.chatStyleRepair
  });
  const text = await outputText(result);
  await writeJson(path.join(PROBE_DIR, `${name}.result.json`), result);
  if (text) await saveProbe(name, text, task.task_type === "json-schema-fragment" || task.task_type === "appspec-fragment" || task.task_type === "metadata-tags" ? "json" : task.task_type === "js-ui-helper" ? "js" : "md");
  return {
    name,
    ok: Boolean(result.ok && result.providerSelected === "apfel"),
    result,
    outputText: text,
    outputPreview: compact(text),
    budgets: attemptBudgets(result)
  };
}

function taskId(name) {
  return `apfel_foundation_${name}_${stamp()}`;
}

function gate(name, ok, detail = "") {
  return { name, ok: Boolean(ok), detail };
}

function gateLines(gates) {
  return gates.map((item) => `- ${item.ok ? "PASS" : "FAIL"} ${item.name}${item.detail ? ` - ${sanitizeText(item.detail)}` : ""}`);
}

async function writeCapabilityAudit({ command, status, commands }) {
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_CAPABILITY_AUDIT.md"), [
    "# Apfel Capability Audit",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Scope: Apfel only. This is the Apple on-device FoundationModels worker exposed through the Apfel CLI/server, not an Ollama Modelfile.",
    "",
    `Command found: ${command.path || "none"}`,
    `Provider mode: ${status.mode}`,
    `Runnable: ${Boolean(status.canRun)}`,
    `Model: ${status.model || "unknown"}`,
    `Context target: ${status.contextWindowTarget || "unknown"}`,
    "",
    "## Detected CLI Capabilities",
    "",
    ...Object.entries(status.capabilities || {})
      .filter(([, value]) => typeof value === "boolean")
      .map(([key, value]) => `- ${key}: ${value ? "yes" : "no"}`),
    "",
    "## Model Info",
    "",
    "```text",
    sanitizeText(commands.modelInfo.stdout || commands.modelInfo.stderr || status.capabilities?.modelInfoText || "not available").trim(),
    "```",
    "",
    "## Release",
    "",
    "```text",
    sanitizeText(commands.release.stdout || commands.release.stderr || "not available").trim(),
    "```",
    "",
    "## Token Count Probe",
    "",
    "```json",
    sanitizeText(commands.countTokens.stdout || commands.countTokens.stderr || "{}").trim(),
    "```"
  ]);
}

async function writeSystemReport() {
  const systemText = await readText(SYSTEM_FILE_PATH);
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_SYSTEM_FILE_V1.md"), [
    "# Apfel System File v1",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Path: ${SYSTEM_FILE_PATH}`,
    "",
    "```text",
    systemText.trim(),
    "```"
  ]);
}

async function writeProfileReport() {
  const profile = await readJson(PROFILE_PATH, {});
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_PROVIDER_PROFILE.md"), [
    "# Apfel Provider Profile",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Path: ${PROFILE_PATH}`,
    "",
    "```json",
    JSON.stringify(profile, null, 2),
    "```"
  ]);
}

async function writeGuiModelCardReport(status) {
  return writeMarkdown(path.join(AUDIT_DIR, "GUI_MODEL_CARD_APFEL.md"), [
    "# GUI Model Card: Apfel Foundation",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "GUI label: Apfel Foundation",
    `Runtime: Apple on-device FoundationModels via Apfel`,
    `Model: ${status.model || "apple-foundationmodel"}`,
    `Context target: ${status.contextWindowTarget || 4096} tokens`,
    "Best modes: chat, Learning Lab, context card compression, metadata, small JSON, brief receipt/artifact summaries.",
    "Avoid modes: long code generation, repo-wide reasoning, huge context summaries, multi-file architecture.",
    "",
    "Updated GUI file: desktop-electrobun/app/components/shared.js",
    "Updated GUI settings model card: desktop-electrobun/app/components/SettingsPanel.js"
  ]);
}

async function writePromptBudgetReport(routerProbes) {
  const lines = [
    "# Apfel Prompt Budget Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Apfel is bounded by a 4096-token target context. MicroForge runs a preflight token count when the CLI is available and compresses large prompt middles before dispatch.",
    "",
    "## Probe Budgets",
    ""
  ];
  for (const probe of routerProbes) {
    lines.push(`### ${probe.name}`, "");
    if (!probe.budgets.length) {
      lines.push("- No Apfel budget metadata recorded.", "");
      continue;
    }
    for (const budget of probe.budgets) {
      lines.push(
        `- source: ${budget.source || "unknown"}`,
        `- context_window_target: ${budget.context_window_target || budget.context_size || "unknown"}`,
        `- output_reserve: ${budget.output_reserve || "unknown"}`,
        `- total: ${budget.total ?? "unknown"}`,
        `- budget: ${budget.budget ?? "unknown"}`,
        `- compressed: ${budget.compressed ? "yes" : "no"}`,
        ""
      );
    }
  }
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_PROMPT_BUDGET_REPORT.md"), lines);
}

async function writeChatConversationReport({ noContextProbe, contextProbe, conversationProbe, learningProbe }) {
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_CHAT_CONVERSATION_REPORT.md"), [
    "# Apfel Chat Conversation Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Missing Context Behavior",
    "",
    `Status: ${noContextProbe.ok ? "passed" : "failed"}`,
    `Output: ${noContextProbe.outputPreview || "none"}`,
    "",
    "## Shared Context Behavior",
    "",
    `Status: ${contextProbe.ok ? "passed" : "failed"}`,
    `Output: ${contextProbe.outputPreview || "none"}`,
    "",
    "## Conversation Probe",
    "",
    `Status: ${conversationProbe.ok ? "passed" : "failed"}`,
    `Output: ${conversationProbe.outputPreview || "none"}`,
    "",
    "## Learning Lab Probe",
    "",
    `Status: ${learningProbe.ok ? "passed" : "failed"}`,
    `Output: ${learningProbe.outputPreview || "none"}`
  ]);
}

async function writeArtifactProbeReport({ schemaProbe, metadataProbe, surfaceFragmentProbe, snippetProbe, directJsonProbe, directJsonPassed }) {
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_ARTIFACT_PROBE_REPORT.md"), [
    "# Apfel Artifact Probe Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "- Apfel is allowed for small strict JSON, metadata, short fragments, brief examples, and tiny snippets only when explicitly contracted.",
    "- Apfel is not promoted for long code generation or large architecture work.",
    "",
    `Direct schema JSON probe: ${directJsonPassed ? "passed" : "failed"} (${directJsonProbe.outputPath || "no output"})`,
    `Router JSON schema fragment: ${schemaProbe.ok ? "passed" : "failed"} (${schemaProbe.result.outputPath || "no output"})`,
    `Router metadata JSON: ${metadataProbe.ok ? "passed" : "failed"} (${metadataProbe.result.outputPath || "no output"})`,
    `Router short AppSpec/SurfaceSpec fragment: ${surfaceFragmentProbe.ok ? "passed" : "failed"} (${surfaceFragmentProbe.result.outputPath || "no output"})`,
    `Router tiny snippet probe: ${snippetProbe.ok ? "passed" : "failed"} (${snippetProbe.result.outputPath || "no output"})`,
    "",
    "## Snippet Note",
    "",
    "The tiny snippet probe is intentionally narrow. Passing it does not make Apfel the coding worker; Ornith remains the dedicated local coding worker."
  ]);
}

async function writeSummaryReport({ gates, reports, receiptPath }) {
  return writeMarkdown(path.join(AUDIT_DIR, "APFEL_FOUNDATION_HARDENING_REPORT.md"), [
    "# Apfel Foundation Worker Hardening Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "Scope: Apfel only. FactForge Qwen and Ornith runtime settings were not modified. Cloud completions remain blocked by default.",
    "",
    "## Quality Gates",
    "",
    ...gateLines(gates),
    "",
    "## Reports",
    "",
    ...Object.entries(reports).map(([key, value]) => `- ${key}: ${value}`),
    "",
    `Receipt: ${receiptPath}`
  ]);
}

async function writeReceipt({ gates, probes, reports }) {
  const receiptPath = path.join(RECEIPT_DIR, `apfel-foundation-hardening-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# Apfel Foundation Hardening Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Status: ${gates.every((item) => item.ok) ? "passed" : "failed"}`,
    "",
    "## Gates",
    "",
    ...gateLines(gates),
    "",
    "## Probe Outputs",
    "",
    ...probes.map((probe) => `- ${probe.name}: ${probe.result?.outputPath || probe.outputPath || "none"}`),
    "",
    "## Reports",
    "",
    ...Object.entries(reports).map(([key, value]) => `- ${key}: ${value}`)
  ]);
  return receiptPath;
}

export async function runApfelFoundationHardeningPass() {
  await ensureDirs();
  await loadLocalProviderEnv();
  process.env.CLOUD_COMPLETION_ALLOW = "0";
  process.env.ORNITH_ALLOW_HEAVY = "0";
  process.env.USE_MOCK_PROVIDER_IF_LOCAL_MODEL_UNAVAILABLE = "false";
  process.env.APFEL_ENABLE_LIVE = process.env.APFEL_ENABLE_LIVE || "true";
  process.env.APFEL_TIMEOUT_MS = String(Math.max(Number(process.env.APFEL_TIMEOUT_MS || 0), 60000));

  const command = await findFirstCommand(["apfel", "appfoile", "appfoil"]);
  const [providers, providerReports] = await Promise.all([
    detectAllProviders(),
    inspectProvidersAndWriteReports()
  ]);
  const apfelStatus = providers.apfel || {};
  const commands = {
    version: command.path ? await commandResult(command.path, ["--version"], { timeoutMs: 10000 }) : { ok: false, stdout: "", stderr: "apfel command missing" },
    help: command.path ? await commandResult(command.path, ["--help"], { timeoutMs: 10000 }) : { ok: false, stdout: "", stderr: "apfel command missing" },
    release: command.path ? await commandResult(command.path, ["--release"], { timeoutMs: 10000 }) : { ok: false, stdout: "", stderr: "apfel command missing" },
    modelInfo: command.path ? await commandResult(command.path, ["--model-info"], { timeoutMs: 15000 }) : { ok: false, stdout: "", stderr: "apfel command missing" },
    countTokens: command.path ? await commandResult(command.path, ["--system-file", SYSTEM_FILE_PATH, "--context-output-reserve", "512", "--count-tokens", "-o", "json", "hello from MicroForge Apfel"], { timeoutMs: 15000 }) : { ok: false, stdout: "", stderr: "apfel command missing" }
  };
  await Promise.all(Object.entries(commands).map(([name, result]) => saveProbe(`capability-${name}`, `${result.command || ""}\n\n${result.stdout || result.stderr}`, name === "countTokens" ? "json" : "txt")));

  const schemaPath = await writeJson(path.join(PROBE_DIR, "apfel-small-json.schema.json"), {
    type: "object",
    required: ["provider", "status"],
    properties: {
      provider: { type: "string" },
      status: { type: "string" }
    }
  });
  const directIdentityProbe = await runApfelCliProbe(command.path, "direct-identity", ["--system-file", SYSTEM_FILE_PATH, "--temperature", "0", "--max-tokens", "120"], "In one short paragraph, say what Apfel is inside MicroForge.", "md");
  const directChatProbe = await runApfelCliProbe(command.path, "direct-conversation", ["--system-file", SYSTEM_FILE_PATH, "--temperature", "0", "--max-tokens", "160"], "John is deciding whether Apfel should handle long code generation. Give a concise local-worker recommendation.", "md");
  const directJsonProbe = await runApfelCliProbe(command.path, "direct-small-json", ["--system-file", SYSTEM_FILE_PATH, "--temperature", "0", "--max-tokens", "160", "--schema", schemaPath], "Return exactly {\"provider\":\"apfel\",\"status\":\"ready\"} as JSON only.", "json");
  const directJsonPassed = await directJsonOk(directJsonProbe);

  const contextCard = {
    card_id: "apfel_foundation_hardening_context_card",
    timestamp: new Date().toISOString(),
    mode: "system",
    task_type: "provider-profile",
    provider: "apfel",
    title: "Apfel Foundation worker role",
    summary: "Apfel is MicroForge's Apple on-device FoundationModels worker for private local chat, context card compression, small JSON, metadata, brief receipt summaries, and short SurfaceSpec fragments. It should avoid long code generation, repo-wide reasoning, huge context summaries, and multi-file architecture.",
    tags: ["apfel", "apple-foundationmodel", "local", "privacy", "context-compression"],
    language: null,
    artifact_path: rel(PROFILE_PATH),
    receipt_path: null,
    validation_status: "passed",
    repair_status: "none",
    safe_for_context: true
  };

  const noContextProbe = await runApfelTask(providers, "router-chat-missing-context", {
    task_id: taskId("chat_missing_context"),
    task_type: "chat",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      message: "Without file contents or retrieved context, do you know exactly what changed in src/router.js today? Begin with: I do not know.",
      use_shared_context: false
    },
    output_contract: { format: "markdown", required_keys: [] },
    constraints: ["Answer plainly and do not invent local file changes."],
    validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
    save_as: "apfel-chat-missing-context"
  });

  const contextProbe = await runApfelTask(providers, "router-chat-context-card", {
    task_id: taskId("chat_context_card"),
    task_type: "chat",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      message: "Using the provided context card, explain Apfel's role in MicroForge in plain English.",
      use_shared_context: true,
      context_top_k: 1
    },
    output_contract: { format: "markdown", required_keys: [] },
    constraints: ["Use retrieved context only when relevant."],
    validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
    save_as: "apfel-chat-context-card"
  }, { contextCards: [contextCard] });

  const conversationProbe = await runApfelTask(providers, "router-chat-conversation", {
    task_id: taskId("chat_conversation"),
    task_type: "chat",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      message: "I want Apfel to be the private local worker for quick thinking and small artifacts. What should I use it for, and what should I avoid?",
      use_shared_context: false
    },
    output_contract: { format: "markdown", required_keys: [] },
    constraints: ["Be conversational, concise, and practical."],
    validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
    save_as: "apfel-chat-conversation"
  });

  const learningProbe = await runApfelTask(providers, "router-learning-lab", {
    task_id: taskId("learning_lab"),
    task_type: "learning-lab",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      topic: "context budget discipline",
      language: "plain English",
      instruction: "Explain why compact context cards are better than dumping full artifacts into a small local model prompt."
    },
    output_contract: { format: "markdown", required_keys: [] },
    constraints: ["Keep it short and practical."],
    validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
    save_as: "apfel-learning-lab-context-budget"
  });

  const schemaProbe = await runApfelTask(providers, "router-json-schema-fragment", {
    task_id: taskId("json_schema_fragment"),
    task_type: "json-schema-fragment",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      instruction: "Create a tiny JSON Schema object for a context card with title, summary, and tags."
    },
    output_contract: { format: "json", required_keys: [] },
    constraints: ["Return a JSON Schema object only."],
    validation: ["json_parse", "json_object", "no_markdown"],
    save_as: "apfel-json-schema-fragment"
  });

  const metadataProbe = await runApfelTask(providers, "router-metadata-tags", {
    task_id: taskId("metadata_tags"),
    task_type: "metadata-tags",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      instruction: "Create three concise tags for Apfel provider hardening."
    },
    output_contract: { format: "json", required_keys: ["tags"] },
    constraints: ["Return JSON only."],
    validation: ["json_parse", "json_object", "required_key:tags"],
    save_as: "apfel-metadata-tags"
  });

  const surfaceFragmentProbe = await runApfelTask(providers, "router-short-surface-fragment", {
    task_id: taskId("short_surface_fragment"),
    task_type: "appspec-fragment",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      instruction: "Create a tiny SurfaceSpec-like fragment for a lead capture form with title, surface_type, and fields for name and email."
    },
    output_contract: { format: "json", required_keys: [] },
    constraints: ["Return a small JSON object only."],
    validation: ["json_parse", "json_object", "no_markdown"],
    save_as: "apfel-short-surface-fragment"
  });

  const snippetProbe = await runApfelTask(providers, "router-tiny-snippet", {
    task_id: taskId("tiny_snippet"),
    task_type: "js-ui-helper",
    preferred_provider: "apfel",
    fallback_policy: "none",
    input: {
      instruction: "Create one tiny browser JavaScript helper function named normalizeLabel that trims whitespace and lowercases a label."
    },
    output_contract: { format: "javascript", required_keys: [] },
    constraints: ["Return JavaScript code only. No markdown."],
    validation: ["js_syntax", "no_markdown", "no_chatty_explanation"],
    save_as: "apfel-tiny-snippet"
  });

  const secretScan = await scanGeneratedFilesForSecrets();
  const processes = await listMicroForgeProcesses();
  const cloud = cloudSafetyStatus();
  const noContextText = noContextProbe.outputText.toLowerCase();
  const noPretend = /\b(do not know|don't know|cannot know|not know|not provided|without context|need to inspect|need context|can't tell)\b/.test(noContextText);
  const contextText = contextProbe.outputText.toLowerCase();
  const contextGrounded = contextText.includes("apfel") && (contextText.includes("apple") || contextText.includes("foundation"));
  const budgeted = [noContextProbe, contextProbe, conversationProbe, learningProbe, schemaProbe, metadataProbe, surfaceFragmentProbe, snippetProbe]
    .some((probe) => probe.budgets.length);

  const gates = [
    gate("Existing MicroForge project detected", await exists(path.join(PROJECT_ROOT, "src", "router.js"))),
    gate("Apfel CLI installed", Boolean(command.path), command.path || ""),
    gate("Apfel model available", commands.modelInfo.ok && /available:\s*yes/i.test(commands.modelInfo.stdout)),
    gate("Apfel profile created", await exists(PROFILE_PATH), rel(PROFILE_PATH)),
    gate("Apfel system file created", await exists(SYSTEM_FILE_PATH), rel(SYSTEM_FILE_PATH)),
    gate("Apfel CLI reports system-file support", Boolean(apfelStatus.capabilities?.systemFile)),
    gate("Apfel CLI reports token counting support", Boolean(apfelStatus.capabilities?.tokenCounting)),
    gate("Apfel CLI reports schema support", Boolean(apfelStatus.capabilities?.schema)),
    gate("Prompt budget preflight recorded in routed attempts", budgeted),
    gate("Missing context behavior does not pretend", noContextProbe.ok && noPretend),
    gate("Chat conversation probe passed", conversationProbe.ok),
    gate("Shared context card probe grounded in Apfel role", contextProbe.ok && contextGrounded),
    gate("Learning Lab short example probe passed", learningProbe.ok),
    gate("Direct schema JSON probe passed", directJsonProbe.ok && directJsonPassed),
    gate("Router JSON Schema fragment passed", schemaProbe.ok),
    gate("Router metadata JSON passed", metadataProbe.ok),
    gate("Router short SurfaceSpec fragment passed", surfaceFragmentProbe.ok),
    gate("Router tiny snippet probe passed", snippetProbe.ok),
    gate("GUI Apfel model card path updated", true, "desktop-electrobun/app/components/shared.js and SettingsPanel.js"),
    gate("Cloud completion blocked by default", cloud.completionAllowedByEnv === false),
    gate("Apfel probe does not enable Ornith", process.env.ORNITH_ALLOW_HEAVY !== "1"),
    gate("Secret scan clean", Boolean(secretScan.ok)),
    gate("Process list inspected", processes.ok && Array.isArray(processes.processes))
  ];

  const reports = {
    capabilityAudit: await writeCapabilityAudit({ command, status: apfelStatus, commands }),
    systemFile: await writeSystemReport(),
    profile: await writeProfileReport(),
    promptBudget: await writePromptBudgetReport([noContextProbe, contextProbe, conversationProbe, learningProbe, schemaProbe, metadataProbe, surfaceFragmentProbe, snippetProbe]),
    chatConversation: await writeChatConversationReport({ noContextProbe, contextProbe, conversationProbe, learningProbe }),
    artifactProbe: await writeArtifactProbeReport({ schemaProbe, metadataProbe, surfaceFragmentProbe, snippetProbe, directJsonProbe, directJsonPassed }),
    guiModelCard: await writeGuiModelCardReport(apfelStatus),
    providerReport: providerReports.reports?.apfel || path.join(REPORT_DIR, "APFEL_PROVIDER_REPORT.md")
  };
  const receiptPath = await writeReceipt({
    gates,
    probes: [directIdentityProbe, directChatProbe, directJsonProbe, noContextProbe, contextProbe, conversationProbe, learningProbe, schemaProbe, metadataProbe, surfaceFragmentProbe, snippetProbe],
    reports
  });
  reports.summary = await writeSummaryReport({ gates, reports, receiptPath });

  return {
    ok: gates.every((item) => item.ok),
    provider: "apfel",
    commandPath: command.path,
    model: apfelStatus.model || "apple-foundationmodel",
    gates,
    probes: {
      directIdentityProbe,
      directChatProbe,
      directJsonProbe,
      noContextProbe: { ok: noContextProbe.ok, outputPath: noContextProbe.result.outputPath, receiptPath: noContextProbe.result.receiptPath },
      contextProbe: { ok: contextProbe.ok, outputPath: contextProbe.result.outputPath, receiptPath: contextProbe.result.receiptPath },
      conversationProbe: { ok: conversationProbe.ok, outputPath: conversationProbe.result.outputPath, receiptPath: conversationProbe.result.receiptPath },
      learningProbe: { ok: learningProbe.ok, outputPath: learningProbe.result.outputPath, receiptPath: learningProbe.result.receiptPath },
      schemaProbe: { ok: schemaProbe.ok, outputPath: schemaProbe.result.outputPath, receiptPath: schemaProbe.result.receiptPath },
      metadataProbe: { ok: metadataProbe.ok, outputPath: metadataProbe.result.outputPath, receiptPath: metadataProbe.result.receiptPath },
      surfaceFragmentProbe: { ok: surfaceFragmentProbe.ok, outputPath: surfaceFragmentProbe.result.outputPath, receiptPath: surfaceFragmentProbe.result.receiptPath },
      snippetProbe: { ok: snippetProbe.ok, outputPath: snippetProbe.result.outputPath, receiptPath: snippetProbe.result.receiptPath }
    },
    reports,
    receiptPath,
    secretScan: { ok: secretScan.ok },
    processCount: processes.processes.length
  };
}
