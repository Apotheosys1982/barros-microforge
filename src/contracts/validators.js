import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { getOutputContract, inferTaskTypeFromPath } from "./outputContracts.js";
import { validateSurfaceSpecText } from "./surfaceSpecValidator.js";
import { commandExists, sanitizeText } from "../providers/types.js";

function runTool(command, args, timeoutMs = 10000) {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: timeoutMs }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: sanitizeText(stdout),
        stderr: sanitizeText(stderr),
        error: error ? sanitizeText(error.message) : null
      });
    });
  });
}

function addCheck(checks, name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail: sanitizeText(detail) });
}

function looksChatty(output) {
  const trimmed = output.trim();
  const chattyStarts = [
    "here is",
    "here's",
    "sure",
    "certainly",
    "of course",
    "explanation:",
    "this code",
    "below is"
  ];
  const lower = trimmed.toLowerCase();
  return chattyStarts.some((starter) => lower.startsWith(starter));
}

function hasMarkdownFence(output) {
  return /```/.test(output);
}

function hasSecretMaterial(output) {
  return /(OPENROUTER_API_KEY|NVIDIA_NIM_API_KEY|APFEL_API_KEY|sk-[A-Za-z0-9_-]{12,}|nvapi-[A-Za-z0-9_-]{12,})/.test(output);
}

function hasCredentialRequest(output) {
  return /(enter your api key|provide your api key|paste your secret|password prompt)/i.test(output);
}

function hasHiddenPromptDump(output) {
  return /@@ApfelFoundationWorkerV1|@@EndApfelFoundationWorkerV1|Identity=ApfelFoundationWorker|You are the Local Micro Worker Router chat mode/i.test(output);
}

function hasNetworkCall(output) {
  return /(fetch\s*\(|XMLHttpRequest|curl_|https?:\/\/|file_get_contents\s*\(\s*['"]https?:)/i.test(output);
}

function hasFileWriteCall(output) {
  return /(file_put_contents|fopen\s*\(|fwrite\s*\(|mkdir\s*\(|unlink\s*\(|rename\s*\(|copy\s*\(|move_uploaded_file)/i.test(output);
}

function bracesBalanced(output) {
  let balance = 0;
  for (const char of output) {
    if (char === "{") balance += 1;
    if (char === "}") balance -= 1;
    if (balance < 0) return false;
  }
  return balance === 0;
}

function parseJson(output) {
  try {
    return { ok: true, value: JSON.parse(output) };
  } catch (error) {
    return { ok: false, error: sanitizeText(error.message) };
  }
}

async function validatePhp({ output, outputPath, checks }) {
  addCheck(checks, "php_opening_tag", output.trimStart().startsWith("<?php"), "Standalone PHP output must begin with <?php.");
  const phpPath = await commandExists("php");
  if (!phpPath) {
    addCheck(checks, "php_lint_available", true, "php not available; syntax lint skipped.");
    return;
  }
  const lint = await runTool(phpPath, ["-l", outputPath], 10000);
  addCheck(checks, "php_lint", lint.ok, lint.stdout || lint.stderr || lint.error || "php -l completed.");
}

async function validateJavaScript({ outputPath, checks }) {
  const nodePath = await commandExists("node");
  if (!nodePath) {
    addCheck(checks, "js_syntax_available", true, "node not available; syntax check skipped.");
    return;
  }
  const syntax = await runTool(nodePath, ["--check", outputPath], 10000);
  addCheck(checks, "js_syntax", syntax.ok, syntax.stdout || syntax.stderr || syntax.error || "node --check completed.");
}

function validateJson({ task, output, contract, checks }) {
  const parsed = parseJson(output);
  addCheck(checks, "json_parse", parsed.ok, parsed.ok ? "JSON parsed." : parsed.error);
  if (!parsed.ok) return;
  const isObject = parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value);
  addCheck(checks, "json_object", isObject, "Root JSON value should be an object.");
  const requiredKeys = task.output_contract?.required_keys || contract.requiredKeys || [];
  for (const key of requiredKeys) {
    addCheck(checks, `required_key:${key}`, Object.hasOwn(parsed.value, key), `Expected key: ${key}`);
  }
  if (task.task_type === "slug-cleanup" && typeof parsed.value.slug === "string") {
    addCheck(
      checks,
      "safe_slug",
      /^[a-z0-9][a-z0-9._-]{0,160}$/i.test(parsed.value.slug) &&
        !parsed.value.slug.includes("..") &&
        !/[\\/]/.test(parsed.value.slug),
      "Slug must be filename-safe."
    );
  }
  if (task.task_type === "surface-spec") {
    const surfaceResult = validateSurfaceSpecText(output, {
      naturalLanguageRequest: task.input?.natural_language_request || task.input?.instruction || null
    });
    for (const check of surfaceResult.checks) {
      addCheck(checks, check.name, check.ok, check.detail);
    }
  }
}

function validateCss({ output, checks }) {
  addCheck(checks, "css_no_html", !/<\/?[a-z][^>]*>/i.test(output), "CSS output must not contain HTML tags.");
  addCheck(checks, "css_balanced_braces", bracesBalanced(output), "CSS braces should be balanced.");
}

export async function validateOutput({ task, output, outputPath }) {
  const contract = getOutputContract(task.task_type);
  const checks = [];
  const normalizedOutput = String(output ?? "");
  const isConversational = Boolean(contract.allowsConversational);

  addCheck(checks, "non_empty_output", normalizedOutput.trim().length > 0, "Output must not be empty.");
  if (!contract.allowsMarkdown) {
    addCheck(checks, "no_markdown_fences", !hasMarkdownFence(normalizedOutput), "Output must not contain markdown fences.");
  }
  if (!isConversational) {
    addCheck(checks, "no_chatty_explanation", !looksChatty(normalizedOutput), "Output must not begin like an explanation.");
  }
  addCheck(checks, "no_secrets", !hasSecretMaterial(normalizedOutput), "Output must not include API keys or secret env names.");
  addCheck(checks, "no_credential_requests", !hasCredentialRequest(normalizedOutput), "Output must not request credentials.");
  addCheck(checks, "no_hidden_prompt_dump", !hasHiddenPromptDump(normalizedOutput), "Output must not echo hidden system prompts or durable worker directives.");
  if (!contract.allowsReferences) {
    addCheck(checks, "no_network_calls", !hasNetworkCall(normalizedOutput), "Output must not include network calls.");
  }
  if (!contract.allowsFileWriteCode && !isConversational) {
    addCheck(checks, "no_file_write_calls", !hasFileWriteCall(normalizedOutput), "Worker code must not write files unless task type allows it.");
  }

  if (contract.outputFormat === "php") {
    await validatePhp({ output: normalizedOutput, outputPath, checks });
  } else if (contract.outputFormat === "json") {
    validateJson({ task, output: normalizedOutput, contract, checks });
  } else if (contract.outputFormat === "css") {
    validateCss({ output: normalizedOutput, checks });
  } else if (contract.outputFormat === "javascript") {
    await validateJavaScript({ outputPath, checks });
  }

  const failed = checks.filter((check) => !check.ok);
  return {
    ok: failed.length === 0,
    status: failed.length === 0 ? "passed" : "failed",
    taskType: task.task_type,
    outputFormat: contract.outputFormat,
    outputPath,
    checks,
    errors: failed.map((check) => `${check.name}: ${check.detail}`)
  };
}

export async function validateFile(filePath, taskType = null) {
  const absolutePath = path.resolve(filePath);
  const inferredTaskType = taskType || inferTaskTypeFromPath(absolutePath);
  const output = await fs.readFile(absolutePath, "utf8");
  return await validateOutput({
    task: {
      task_id: `manual_validate_${path.basename(filePath)}`,
      task_type: inferredTaskType,
      output_contract: {}
    },
    output,
    outputPath: absolutePath
  });
}
