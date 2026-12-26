import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { sanitizeText } from "../providers/types.js";

const SNIPPET_TASKS = new Set([
  "php-validator",
  "php-csv-writer",
  "php-config-loader",
  "php-receipt-renderer",
  "css-component",
  "js-ui-helper",
  "regex-parser-helper",
  "json-schema-fragment",
  "appspec-fragment",
  "test-fixture"
]);

const SECRET_TEXT_PATTERN = /(sk-[A-Za-z0-9_-]{12,}|sk-or-v1-[A-Za-z0-9_-]+|nvapi-[A-Za-z0-9_-]+|api[_-]?key|credential|secret|password)/i;
const CREDENTIAL_PATH_PATTERN = /(Credentials|config\/secrets|\.env|keychain|secret)/i;

function compact(value, maxChars = 500) {
  const text = sanitizeText(String(value ?? ""))
    .replace(/sk-or-v1-[A-Za-z0-9_-]+/g, "sk-or-v1-[REDACTED]")
    .replace(/nvapi-[A-Za-z0-9_-]+/g, "nvapi-[REDACTED]")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxChars ? `${text.slice(0, maxChars)}...` : text;
}

function safePath(value) {
  if (!value) return null;
  const resolved = path.resolve(String(value));
  return CREDENTIAL_PATH_PATTERN.test(resolved) ? null : resolved;
}

function dedupe(values) {
  return [...new Set(values.map((value) => compact(value, 80).toLowerCase()).filter(Boolean))];
}

function inferMode(task) {
  if (task.input?.mode === "learning_lab" || task.input?.mode === "learning-lab" || task.task_type === "learning-lab") return "learning-lab";
  if (task.task_type === "surface-spec") return "surface-spec";
  if (task.task_type === "chat") return "chat";
  if (SNIPPET_TASKS.has(task.task_type)) return "snippet-forge";
  return "system";
}

function inferLanguage(taskType, outputPath = "") {
  if (taskType.startsWith("php-")) return "php";
  if (taskType === "css-component") return "css";
  if (taskType === "js-ui-helper" || taskType === "regex-parser-helper") return "javascript";
  if (taskType.includes("json") || taskType === "appspec-fragment" || taskType === "test-fixture") return "json";
  if (taskType === "learning-lab") return null;
  const ext = path.extname(outputPath).replace(".", "").toLowerCase();
  return ext || null;
}

function inputTopic(task) {
  const input = task.input || {};
  return compact(
    input.topic ||
    input.concept ||
    input.message ||
    input.instruction ||
    input.natural_language_request ||
    JSON.stringify(input),
    220
  );
}

function inputRequest(task) {
  const input = task.input || {};
  return compact(
    input.instruction ||
    input.natural_language_request ||
    input.context ||
    input.message ||
    input.topic ||
    input.concept ||
    "",
    360
  );
}

async function readJsonFile(filePath) {
  if (!filePath) return null;
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

async function readTextPreview(filePath, maxChars = 500) {
  if (!filePath) return "";
  try {
    return compact(await fs.readFile(filePath, "utf8"), maxChars);
  } catch {
    return "";
  }
}

async function surfaceSpecSummary(task, outputPath, validationStatus) {
  const spec = await readJsonFile(outputPath);
  if (!spec) {
    return {
      title: validationStatus === "passed" ? "SurfaceSpec output" : "Failed SurfaceSpec output",
      summary: `SurfaceSpec task for: ${inputTopic(task)}`,
      tags: ["surface-spec"],
      surface_type: null
    };
  }
  const fields = Array.isArray(spec.fields) ? spec.fields.map((field) => field.label || field.name || field.storage_key).filter(Boolean) : [];
  const sections = Array.isArray(spec.sections) ? spec.sections.map((section) => section.heading || section.section_id).filter(Boolean) : [];
  const actions = Array.isArray(spec.actions) ? spec.actions.map((action) => action.label || action.action_id).filter(Boolean) : [];
  const title = compact(spec.title || "SurfaceSpec output", 120);
  const summary = [
    `${title}: ${compact(spec.purpose || inputTopic(task), 180)}`,
    fields.length ? `Fields: ${fields.slice(0, 12).join(", ")}` : null,
    sections.length ? `Sections: ${sections.slice(0, 8).join(", ")}` : null,
    actions.length ? `Actions: ${actions.slice(0, 5).join(", ")}` : null
  ].filter(Boolean).join(" ");
  return {
    title,
    summary: compact(summary, 700),
    tags: dedupe(["surface-spec", spec.surface_type, ...fields, ...sections]),
    surface_type: spec.surface_type || null
  };
}

async function snippetSummary(task, outputPath, validationStatus) {
  const language = inferLanguage(task.task_type, outputPath);
  const topic = inputTopic(task);
  return {
    title: compact(`${language || "snippet"} ${task.task_type}`, 120),
    summary: compact(`${validationStatus === "passed" ? "Generated" : "Attempted"} ${task.task_type} for: ${topic}`, 500),
    tags: dedupe(["snippet", "snippet-forge", language, task.task_type, topic]),
    language
  };
}

async function learningLabSummary(task, outputPath) {
  const topic = inputTopic(task);
  const request = inputRequest(task);
  const preview = await readTextPreview(outputPath, 260);
  return {
    title: compact(task.input?.topic || task.input?.concept || topic || "Learning Lab run", 120),
    summary: compact([
      `Learning Lab topic: ${topic}.`,
      request && request !== topic ? `Request: ${request}.` : null,
      preview ? `Example summary: ${preview}` : null
    ].filter(Boolean).join(" "), 850),
    tags: dedupe(["learning-lab", task.input?.language, task.input?.topic, task.input?.concept, topic, request]),
    language: task.input?.language || inferLanguage(task.task_type, outputPath)
  };
}

async function chatSummary(task, outputPath) {
  const message = inputTopic(task);
  const preview = await readTextPreview(outputPath, 320);
  return {
    title: compact(`Chat: ${message || "workspace conversation"}`, 120),
    summary: compact(`User asked: ${message}. Assistant response summary: ${preview}`, 700),
    tags: dedupe(["chat", "workspace", "surface-spec", "microforge", message]),
    language: null
  };
}

function repairStatus(attempts = []) {
  const accepted = attempts.find((attempt) => attempt.status === "accepted") || attempts[attempts.length - 1] || {};
  if (accepted.repaired) return "deterministic_repair";
  if (accepted.autoRepairAttempt) return "provider_repair";
  return "none";
}

function safeForContext(card) {
  const text = [card.title, card.summary, ...(card.tags || [])].join(" ");
  if (SECRET_TEXT_PATTERN.test(text)) return false;
  if (card.artifact_path && CREDENTIAL_PATH_PATTERN.test(card.artifact_path)) return false;
  if (card.receipt_path && CREDENTIAL_PATH_PATTERN.test(card.receipt_path)) return false;
  return true;
}

export async function createContextCardForTaskRun({
  task,
  provider,
  outputPath,
  receiptPath,
  validationResult,
  attempts = []
}) {
  const mode = inferMode(task);
  const validationStatus = validationResult?.status || "skipped";
  let details;
  if (mode === "surface-spec") {
    details = await surfaceSpecSummary(task, outputPath, validationStatus);
  } else if (mode === "snippet-forge") {
    details = await snippetSummary(task, outputPath, validationStatus);
  } else if (mode === "learning-lab") {
    details = await learningLabSummary(task, outputPath);
  } else if (mode === "chat") {
    details = await chatSummary(task, outputPath);
  } else {
    details = {
      title: compact(`${task.task_type} task`, 120),
      summary: compact(`${validationStatus === "passed" ? "Completed" : "Failed"} ${task.task_type}: ${inputTopic(task)}`, 500),
      tags: dedupe(["system", task.task_type]),
      language: inferLanguage(task.task_type, outputPath)
    };
  }

  const card = {
    schema_version: "context_card.v0.1",
    card_id: `ctx_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    mode,
    task_type: task.task_type,
    provider: provider || "unknown",
    title: details.title,
    summary: details.summary,
    tags: dedupe(details.tags || []),
    language: details.language || null,
    surface_type: details.surface_type || null,
    artifact_path: safePath(outputPath),
    receipt_path: safePath(receiptPath),
    validation_status: validationStatus === "passed" ? "passed" : validationStatus === "failed" ? "failed" : "skipped",
    repair_status: repairStatus(attempts),
    safe_for_context: true,
    session_id: task.input?.session_id || null,
    project_id: task.input?.project_id || "local-micro-worker-router"
  };
  card.safe_for_context = safeForContext(card);
  return card;
}

export function formatContextCardForDisplay(card) {
  return [
    `${card.card_id} | ${card.mode} | ${card.validation_status}`,
    card.title,
    card.summary,
    card.artifact_path ? `Artifact: ${card.artifact_path}` : null,
    card.receipt_path ? `Receipt: ${card.receipt_path}` : null,
    card.tags?.length ? `Tags: ${card.tags.join(", ")}` : null
  ].filter(Boolean).join("\n");
}
