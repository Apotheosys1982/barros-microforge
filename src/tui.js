#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import {
  cancel,
  intro,
  isCancel,
  note,
  outro,
  select,
  spinner,
  text
} from "@clack/prompts";
import { detectAllProviders, PROJECT_ROOT, REPORT_FILES, runTask } from "./router.js";
import { listContracts } from "./contracts/outputContracts.js";
import { makeSurfaceSpecTask, SURFACE_SPEC_REQUIRED_KEYS } from "./contracts/surfaceSpecContract.js";
import { surfaceValidate } from "./surface-tools.js";
import { recentContextCards, searchContextCards } from "./context/contextCache.js";
import { formatContextCardForDisplay } from "./context/contextCards.js";
import { retrieveContextCardsForTask } from "./context/retriever.js";
import { detectOtherTuiProcesses } from "./process-control.js";

const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const OUTPUT_PREVIEW_LINE_LIMIT = 80;

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function ensureDirs() {
  await fs.mkdir(RECEIPTS_DIR, { recursive: true });
  await fs.mkdir(path.dirname(REPORT_FILES.tui), { recursive: true });
}

function parseArgs(argv) {
  return {
    sample: argv.includes("--sample"),
    noOpen: argv.includes("--no-open")
  };
}

function providerSummary(statuses) {
  return Object.values(statuses)
    .map((status) => `${status.provider}: ${status.canRun ? "available" : status.installed ? "detected/not runnable" : "missing"} (${status.mode})`)
    .join("\n");
}

async function writeTuiReport(result, mode = "interactive") {
  await ensureDirs();
  const lines = [
    "# TUI Build Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `Mode: ${mode}`,
    `Result: ${result.ok ? "passed" : "failed"}`,
    result.outputPath ? `Output: ${result.outputPath}` : "Output: none",
    result.receiptPath ? `Receipt: ${result.receiptPath}` : "Receipt: none",
    "",
    "The TUI is a task runner with an optional routed chat mode."
  ];
  await fs.writeFile(REPORT_FILES.tui, `${lines.join("\n")}\n`, "utf8");
  if (result.taskType === "surface-spec") {
    await fs.writeFile(
      REPORT_FILES.tuiSurfaceSpec,
      [
        "# TUI SurfaceSpec Report",
        "",
        `Generated: ${new Date().toISOString()}`,
        "",
        `Mode: ${mode}`,
        `Result: ${result.ok ? "passed" : "failed"}`,
        result.outputPath ? `SurfaceSpec output: ${result.outputPath}` : "SurfaceSpec output: none",
        result.receiptPath ? `Router receipt: ${result.receiptPath}` : "Router receipt: none",
        "",
        "SurfaceSpec is exposed as the primary TUI task."
      ].join("\n") + "\n",
      "utf8"
    );
  }
  const receiptPath = path.join(RECEIPTS_DIR, `tui-sample-run-${stamp()}.md`);
  await fs.writeFile(
    receiptPath,
    [
      "# TUI Sample Run Receipt",
      "",
      `Timestamp: ${new Date().toISOString()}`,
      `Mode: ${mode}`,
      `Task ID: ${result.taskId}`,
      `Task Type: ${result.taskType}`,
      `Provider: ${result.providerSelected}`,
      `Validation: ${result.validationStatus}`,
      result.outputPath ? `Output: ${result.outputPath}` : "Output: none",
      result.receiptPath ? `Router receipt: ${result.receiptPath}` : "Router receipt: none"
    ].join("\n") + "\n",
    "utf8"
  );
  return receiptPath;
}

function sampleTask() {
  return makeSurfaceSpecTask({
    instruction: "Create a SurfaceSpec for a local service business lead capture page for a towing company dispatcher applicant workflow. The surface should collect candidate name, phone, email, availability, dispatch experience, typing speed, and notes, then produce a receipt for human review.",
    provider: "apfel",
    fallbackPolicy: "local_only",
    taskId: `tui_sample_surface_spec_${stamp()}`,
    saveAs: "tui-sample-surface-spec"
  });
}

function genericSampleTask(taskType, contracts) {
  if (taskType === "surface-spec") return sampleTask();
  if (taskType === "chat") {
    return {
      task_id: `tui_sample_chat_${stamp()}`,
      task_type: "chat",
      preferred_provider: "auto",
      fallback_policy: "local_only",
      input: {
        message: "Help me think through the next useful upgrade for the local SurfaceSpec factory."
      },
      output_contract: {
        format: contracts[taskType].outputFormat,
        required_keys: []
      },
      constraints: ["Use the router chat system prompt", "Keep the answer practical and on-brand"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "tui-sample-chat"
    };
  }
  return {
    task_id: `tui_sample_${taskType}_${stamp()}`,
    task_type: taskType,
    preferred_provider: "auto",
    fallback_policy: "local_only",
    input: {
      instruction: `Create a small ${taskType} artifact for router validation.`
    },
    output_contract: {
      format: contracts[taskType].outputFormat,
      required_keys: contracts[taskType].requiredKeys || []
    },
    constraints: ["Return only the contracted artifact", "No markdown", "No prose"],
    validation: [],
    save_as: `tui-sample-${taskType}`
  };
}

async function runSample() {
  await ensureDirs();
  const statuses = await detectAllProviders();
  const result = await runTask(sampleTask(), { providerStatuses: statuses });
  const surfaceValidation = result.outputPath ? await surfaceValidate(result.outputPath) : null;
  const tuiReceiptPath = await writeTuiReport(result, "sample");
  process.stdout.write(`${JSON.stringify({ ok: Boolean(result.ok && surfaceValidation?.ok), result, surfaceValidation, tuiReceiptPath, providerSummary: providerSummary(statuses) }, null, 2)}\n`);
}

async function readJson(filePath) {
  const absolutePath = path.resolve(PROJECT_ROOT, filePath);
  return JSON.parse(await fs.readFile(absolutePath, "utf8"));
}

function assertNotCanceled(value) {
  if (isCancel(value)) {
    cancel("TUI run cancelled.");
    process.exit(0);
  }
  return value;
}

function clipboardWrite(value) {
  return new Promise((resolve) => {
    const child = execFile("pbcopy", [], (error) => resolve(!error));
    child.stdin.end(value);
  });
}

async function openPath(targetPath) {
  if (!targetPath) return;
  const child = spawn("open", [targetPath], { stdio: "ignore", detached: true });
  child.unref();
}

function taskOptions(contracts) {
  return Object.keys(contracts).sort((a, b) => {
    if (a === "surface-spec") return -1;
    if (b === "surface-spec") return 1;
    if (a === "chat") return -1;
    if (b === "chat") return 1;
    if (a === "appspec-fragment") return 1;
    if (b === "appspec-fragment") return -1;
    return a.localeCompare(b);
  });
}

function isSnippetTask(taskType) {
  return [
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
  ].includes(taskType);
}

function contextToggleOptions(taskType) {
  const defaultYes = taskType === "chat" || taskType === "learning-lab";
  const yes = { value: "yes", label: defaultYes ? "Yes (recommended)" : "Yes" };
  const no = { value: "no", label: defaultYes ? "No" : "No (recommended)" };
  return defaultYes ? [yes, no] : [no, yes];
}

async function maybeAttachSharedContext(rawTask, taskType) {
  if (!["chat", "learning-lab", "surface-spec"].includes(taskType) && !isSnippetTask(taskType)) {
    return rawTask;
  }
  const useContext = assertNotCanceled(await select({
    message: "Use shared context?",
    options: contextToggleOptions(taskType)
  })) === "yes";
  rawTask.input = rawTask.input || {};
  rawTask.input.use_shared_context = useContext;
  if (!useContext) return rawTask;

  const cards = await retrieveContextCardsForTask(rawTask);
  if (!cards.length) {
    note("No relevant context cards found.", "Shared Context");
    return rawTask;
  }
  note(cards.map(formatContextCardForDisplay).join("\n\n---\n\n"), "Retrieved Context Cards");
  const accept = assertNotCanceled(await select({
    message: "Use these context cards for this run?",
    options: [
      { value: "accept", label: "Use retrieved context" },
      { value: "skip", label: "Skip context for this run" }
    ]
  }));
  if (accept === "accept") {
    rawTask.input.shared_context_cards = cards;
  } else {
    rawTask.input.use_shared_context = false;
  }
  return rawTask;
}

async function promptForTask(contracts) {
  const taskType = assertNotCanceled(await select({
    message: "Task type",
    options: taskOptions(contracts).map((key) => ({ value: key, label: key === "appspec-fragment" ? "legacy-appspec-fragment" : key }))
  }));
  const preferredProviderOption = taskType === "surface-spec" || taskType === "chat" || taskType === "learning-lab"
    ? { value: "factforge-qwen-v3-8k", label: "factforge-qwen-v3-8k (recommended)" }
    : { value: "auto", label: "auto (recommended)" };
  const providerOptions = [
    preferredProviderOption,
    { value: "auto", label: "auto" },
    { value: "factforge-qwen-v3-8k", label: "factforge-qwen-v3-8k" },
    { value: "gemma4", label: "gemma4-surface-briefing" },
    { value: "apfel", label: "apfel" },
    { value: "qwen-small", label: "qwen-small" },
    { value: "ornith", label: "ornith" },
    { value: "openrouter", label: "openrouter" },
    { value: "nvidia-nim", label: "nvidia-nim" },
    { value: "omniroute", label: "omniroute (local gateway)" },
    { value: "ninerouter", label: "9router (local gateway)" },
    { value: "mock", label: "mock" }
  ].filter((option, index, options) => options.findIndex((item) => item.value === option.value) === index);
  const provider = assertNotCanceled(await select({
    message: "Provider",
    options: providerOptions
  }));
  const fallbackPolicy = assertNotCanceled(await select({
    message: "Fallback policy",
    options: [
      { value: "local_only", label: "local_only" },
      { value: "none", label: "none" },
      { value: "cloud_allowed", label: "cloud_allowed" }
    ]
  }));
  const inputMode = assertNotCanceled(await select({
    message: "Input",
    options: [
      { value: "paste", label: "paste instruction/context" },
      { value: "sample", label: "use sample task" },
      { value: "file", label: "open input file" }
    ]
  }));

  let rawTask;
  if (inputMode === "sample") {
    rawTask = genericSampleTask(taskType, contracts);
  } else if (inputMode === "file") {
    const inputPath = assertNotCanceled(await text({
      message: "Input JSON file path, relative to project root or absolute",
      placeholder: "scratch/inputs/sample-schema-task.json"
    }));
    rawTask = await readJson(inputPath);
  } else {
    const instruction = assertNotCanceled(await text({
      message: "Instruction/context",
      placeholder: taskType === "surface-spec"
        ? "Describe the surface or workflow you want."
        : taskType === "chat"
          ? "Ask for help shaping a SurfaceSpec, workflow, model route, or product surface."
          : "Paste the bounded task input here."
    }));
    rawTask = taskType === "surface-spec" ? makeSurfaceSpecTask({
      instruction,
      provider,
      fallbackPolicy,
      taskId: `tui_surface_spec_${stamp()}`,
      saveAs: "tui-surface-spec"
    }) : taskType === "chat" ? {
      task_id: `tui_chat_${stamp()}`,
      task_type: "chat",
      preferred_provider: provider,
      fallback_policy: fallbackPolicy,
      input: { message: instruction },
      output_contract: {
        format: contracts[taskType].outputFormat,
        required_keys: []
      },
      constraints: ["Use the router chat system prompt", "Keep the answer practical and on-brand"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "tui-chat"
    } : {
      task_id: `tui_${taskType}_${stamp()}`,
      task_type: taskType,
      preferred_provider: provider,
      fallback_policy: fallbackPolicy,
      input: { instruction },
      output_contract: {
        format: contracts[taskType].outputFormat,
        required_keys: contracts[taskType].requiredKeys || []
      },
      constraints: ["Return only the contracted artifact", "No markdown", "No prose"],
      validation: [],
      save_as: `tui-${taskType}`
    };
  }

  rawTask.preferred_provider = provider;
  rawTask.fallback_policy = fallbackPolicy;
  rawTask = await maybeAttachSharedContext(rawTask, taskType);
  return { rawTask, taskType, provider };
}

async function showRecentContextCards() {
  const cards = await recentContextCards(8);
  note(cards.length ? cards.map(formatContextCardForDisplay).join("\n\n---\n\n") : "No context cards yet.", "Recent Context Cards");
}

async function searchContextCache() {
  const query = assertNotCanceled(await text({
    message: "Search context cache",
    placeholder: "php validation"
  }));
  const cards = await searchContextCards(query, { topK: 8 });
  note(cards.length ? cards.map(formatContextCardForDisplay).join("\n\n---\n\n") : "No matching context cards.", "Context Search");
}

async function outputPreview(outputPath, outputFormat) {
  if (!outputPath) return null;
  const raw = await fs.readFile(outputPath, "utf8");
  let display = raw.trimEnd();
  const shouldPrettyPrint = outputFormat === "json" || outputPath.toLowerCase().endsWith(".json");
  if (shouldPrettyPrint) {
    try {
      display = JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      display = raw.trimEnd();
    }
  }
  const lines = display.split(/\r?\n/);
  const previewLines = lines.slice(0, OUTPUT_PREVIEW_LINE_LIMIT);
  return {
    text: previewLines.join("\n"),
    totalLines: lines.length,
    truncated: lines.length > OUTPUT_PREVIEW_LINE_LIMIT,
    prettyPrinted: shouldPrettyPrint
  };
}

async function surfaceSpecResultSummary(outputPath) {
  if (!outputPath) return [];
  try {
    const spec = JSON.parse(await fs.readFile(outputPath, "utf8"));
    return [
      spec.title ? `SurfaceSpec title: ${spec.title}` : null,
      spec.surface_type ? `Surface type: ${spec.surface_type}` : null,
      Array.isArray(spec.fields) ? `Fields: ${spec.fields.map((field) => field.label || field.name || field.storage_key).filter(Boolean).join(", ")}` : null,
      Array.isArray(spec.sections) ? `Sections: ${spec.sections.map((section) => section.heading || section.section_id).filter(Boolean).join(", ")}` : null,
      Array.isArray(spec.actions) ? `Actions: ${spec.actions.map((action) => action.label || action.action_id).filter(Boolean).join(", ")}` : null
    ].filter(Boolean);
  } catch {
    return [];
  }
}

async function showResultScreen({ result, taskType, contracts, tuiReceiptPath, surfaceValidation }) {
  const contract = contracts[taskType] || {};
  const preview = result.outputPath ? await outputPreview(result.outputPath, contract.outputFormat) : null;
  const surfaceSummary = taskType === "surface-spec" ? await surfaceSpecResultSummary(result.outputPath) : [];

  note(
    [
      `Status: ${result.validationStatus}`,
      `Provider: ${result.providerSelected}`,
      ...surfaceSummary,
      `Output: ${result.outputPath || "none"}`,
      `Receipt: ${result.receiptPath || "none"}`,
      `TUI receipt: ${tuiReceiptPath}`,
      result.chatFidelity ? `Context fidelity: ${result.chatFidelity.finalFidelityStatus}` : null,
      result.chatFidelity?.mustMentionTerms?.length ? `Must preserve: ${result.chatFidelity.mustMentionTerms.join(", ")}` : null,
      result.chatFidelity?.finalMissingTerms?.length ? `Missing after repair: ${result.chatFidelity.finalMissingTerms.join(", ")}` : null,
      result.chatStyleFidelity ? `Style fidelity: ${result.chatStyleFidelity.finalStyleStatus}` : null,
      result.chatStyleFidelity?.warnings?.length ? `Style warnings: ${result.chatStyleFidelity.warnings.join(", ")}` : null,
      result.chatStyleFidelity?.finalViolations?.length ? `Style violations: ${result.chatStyleFidelity.finalViolations.join(", ")}` : null,
      surfaceValidation ? `SurfaceSpec validation: ${surfaceValidation.status}` : null,
      surfaceValidation?.errors?.length ? `Missing/errors: ${surfaceValidation.errors.slice(0, 8).join("; ")}` : null
    ].filter(Boolean).join("\n"),
    "Result"
  );

  if (taskType === "chat" && result.retrievedContextCards?.length) {
    note(
      result.retrievedContextCards
        .map((card) => [
          `${card.card_id} | ${card.mode} | score=${card.retrieval_score ?? "n/a"}`,
          card.title,
          card.artifact_path ? `Artifact: ${card.artifact_path}` : null,
          card.receipt_path ? `Receipt: ${card.receipt_path}` : null
        ].filter(Boolean).join("\n"))
        .join("\n\n---\n\n"),
      "Retrieved Context"
    );
  }

  if (result.ok && preview) {
    note(
      [
        preview.text,
        preview.truncated ? `... ${preview.totalLines - OUTPUT_PREVIEW_LINE_LIMIT} more lines not shown` : null
      ].filter(Boolean).join("\n"),
      preview.prettyPrinted ? `Output Preview: JSON first ${OUTPUT_PREVIEW_LINE_LIMIT} lines` : `Output Preview: first ${OUTPUT_PREVIEW_LINE_LIMIT} lines`
    );
  }

  if (!result.ok) {
    const action = assertNotCanceled(await select({
      message: "Next action",
      options: [
        { value: "open-output", label: "Open output" },
        { value: "copy-output-path", label: "Copy output path" },
        { value: "copy-receipt-path", label: "Copy receipt path" },
        { value: "open-receipt", label: "Open receipt" },
        { value: "run-another", label: "Run another task" },
        { value: "exit", label: "Exit" }
      ]
    }));
    if (action === "open-output") await openPath(result.outputPath);
    if (action === "copy-output-path") await clipboardWrite(result.outputPath || "");
    if (action === "copy-receipt-path") await clipboardWrite(result.receiptPath || "");
    if (action === "open-receipt") await openPath(result.receiptPath);
    return action;
  }

  while (true) {
    const action = assertNotCanceled(await select({
      message: "Next action",
      options: [
        { value: "open-output", label: "Open output" },
        { value: "copy-output", label: "Copy output to clipboard" },
        { value: "copy-output-path", label: "Copy output path" },
        { value: "copy-receipt-path", label: "Copy receipt path" },
        { value: "open-receipt", label: "Open receipt" },
        { value: "run-another", label: "Run another task" },
        { value: "exit", label: "Exit" }
      ]
    }));

    if (action === "open-output") {
      await openPath(result.outputPath);
      note(result.outputPath || "No output path available.", "Open Output");
      continue;
    }
    if (action === "copy-output") {
      if (result.outputPath) {
        await clipboardWrite(await fs.readFile(result.outputPath, "utf8"));
        note("Output copied to clipboard.", "Clipboard");
      } else {
        note("No output file is available to copy.", "Clipboard");
      }
      continue;
    }
    if (action === "copy-output-path") {
      await clipboardWrite(result.outputPath || "");
      note(result.outputPath || "No output path available.", "Output Path");
      continue;
    }
    if (action === "copy-receipt-path") {
      await clipboardWrite(result.receiptPath || "");
      note(result.receiptPath || "No receipt path available.", "Receipt Path");
      continue;
    }
    if (action === "open-receipt") {
      await openPath(result.receiptPath);
      note(result.receiptPath || "No receipt path available.", "Open Receipt");
      continue;
    }
    return action;
  }
}

async function runInteractive() {
  await ensureDirs();
  intro("Local Micro Worker Router");
  const otherTuis = await detectOtherTuiProcesses(process.pid);
  if (otherTuis.length) {
    note(
      otherTuis.map((processInfo) => `${processInfo.pid}: ${processInfo.command}`).join("\n"),
      "Existing TUI Session"
    );
  }
  const statusSpinner = spinner();
  statusSpinner.start("Checking providers");
  const statuses = await detectAllProviders();
  statusSpinner.stop("Provider status ready");
  note(providerSummary(statuses), "Providers");

  const contracts = listContracts();

  while (true) {
    const mainAction = assertNotCanceled(await select({
      message: "Action",
      options: [
        { value: "run", label: "Run task" },
        { value: "recent-context", label: "View recent context cards" },
        { value: "search-context", label: "Search context cache" },
        { value: "exit", label: "Exit" }
      ]
    }));
    if (mainAction === "recent-context") {
      await showRecentContextCards();
      continue;
    }
    if (mainAction === "search-context") {
      await searchContextCache();
      continue;
    }
    if (mainAction === "exit") break;

    const { rawTask, taskType, provider } = await promptForTask(contracts);
    note(
      taskType === "surface-spec"
        ? `SurfaceSpec v0.1 required keys:\n${SURFACE_SPEC_REQUIRED_KEYS.join(", ")}`
        : taskType === "chat"
          ? "Chat mode uses the router's branded workspace system prompt and saves the response as Markdown."
        : JSON.stringify(rawTask.output_contract || contracts[taskType], null, 2),
      "Output Contract"
    );

    const runSpinner = spinner();
    runSpinner.start("Running task");
    const result = await runTask(rawTask, { providerStatuses: statuses, type: taskType, provider });
    const surfaceValidation = taskType === "surface-spec" && result.outputPath ? await surfaceValidate(result.outputPath) : null;
    runSpinner.stop(result.ok ? "Task passed validation" : "Task failed validation");

    const tuiReceiptPath = await writeTuiReport(result, "interactive");
    const nextAction = await showResultScreen({ result, taskType, contracts, tuiReceiptPath, surfaceValidation });
    if (nextAction === "run-another") {
      continue;
    }
    break;
  }
  outro("Done.");
}

const args = parseArgs(process.argv.slice(2));
if (args.sample) {
  runSample().catch((error) => {
    process.stdout.write(`${JSON.stringify({ ok: false, error: error.message }, null, 2)}\n`);
    process.exitCode = 1;
  });
} else {
  runInteractive().catch((error) => {
    cancel(error.message);
    process.exitCode = 1;
  });
}
