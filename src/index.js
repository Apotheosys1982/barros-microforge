#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import {
  createManualReceiptForOutput,
  detectAllProviders,
  findReceiptForOutput,
  inspectProvidersAndWriteReports,
  PROJECT_ROOT,
  runProviderSmokeTests,
  runTask,
  validateOutputFile,
  writeChatAnswerFidelityReport
} from "./router.js";
import { runApfelTests, serveApfel } from "./apfel-tools.js";
import { surfaceCompare, surfaceExport, surfaceLatest, surfacePreview, surfaceSample, surfaceValidate } from "./surface-tools.js";
import { normalizeProviderName, sanitizeText } from "./providers/types.js";
import {
  getContextCard,
  recentContextCards,
  rebuildContextCache,
  searchContextCards,
  contextCacheHealth
} from "./context/contextCache.js";
import { detectQwenSmall } from "./providers/qwen-small.js";
import { appendDeterministicContextNote } from "./contracts/chatAnswerRepair.js";
import { validateChatAnswerFidelity } from "./contracts/chatFidelityValidator.js";
import { listMicroForgeProcesses, stopMicroForgeHelperProcesses } from "./process-control.js";
import { cloudSafetyStatus, scanGeneratedFilesForSecrets } from "./safety.js";
import {
  compactContext,
  hardeningHealth,
  pruneContext,
  runHardeningRegressionSuite,
  writeHardeningReports
} from "./hardening.js";
import {
  buildOrnithWorker,
  inventoryOrnithWorker,
  ORNITH_WORKER_MODEL,
  writeOrnithWorkerTestReport
} from "./ornith-worker.js";
import {
  buildGemma4Worker,
  collectGemma4MtpEvidence,
  GEMMA4_WORKER_MODEL,
  inventoryGemma4Worker,
  writeGemma4WorkerTestReport
} from "./gemma4-worker.js";
import { runApfelFoundationHardeningPass } from "./apfel-hardening.js";
import { terminalCheck, terminalCleanup, terminalSessions, terminalSmoke } from "./terminal/terminalCheck.js";
import { loadRegistry } from "./application-layer/registryLoader.js";
import { applicationLayerHealth, writeApplicationLayerReceipt } from "./application-layer/healthResolver.js";
import { runAgentToTestedChangeFlow, runSurfaceSpecToArtifactFlow } from "./application-layer/flows.js";
import { runWorkerRegistrySync } from "./application-layer/sync/workerRegistrySync.js";
import { writeApplicationLayerReports } from "./application-layer/reports.js";
import { buildDeepSeekWorker, DEEPSEEK_WORKER_MODEL, inventoryDeepSeekWorker } from "./deepseek-worker.js";
import { dispatchSocialEngineCommand, generateNextSocialPost, loadSocialContentState, socialContentHealth } from "./application-layer/socialContentEngine.js";

function parseArgs(argv) {
  const command = argv[2] || "help";
  const args = { _: [] };
  for (let index = 3; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith("--")) {
      const [rawKey, inlineValue] = item.slice(2).split(/=(.*)/s);
      if (inlineValue !== undefined && inlineValue !== "") {
        args[rawKey] = inlineValue;
      } else {
        const next = argv[index + 1];
        if (next && !next.startsWith("--")) {
          args[rawKey] = next;
          index += 1;
        } else {
          args[rawKey] = true;
        }
      }
    } else {
      args._.push(item);
    }
  }
  return { command, args };
}

async function readJson(filePath) {
  const absolutePath = path.resolve(PROJECT_ROOT, filePath);
  const text = await fs.readFile(absolutePath, "utf8");
  return JSON.parse(text);
}

function printJson(value) {
  if (value?.ok === false) process.exitCode = 1;
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function readPipedStdin() {
  if (process.stdin.isTTY) return "";
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk.toString("utf8");
  }
  return input.trim();
}

function help() {
  return {
    ok: true,
    commands: {
      inspect: "Detect providers and write reports.",
      "test:providers": "Run local provider smoke tests when providers are runnable.",
      "test:apfel": "Install/report/smoke-test Apfel CLI and server.",
      "serve:apfel": "Start a foreground Apfel server, choosing a fallback port if 11434 is not Apfel.",
      "apfel:hardening": "Run Apfel Foundation worker hardening probes and write reports.",
      health: "Run provider/process/context/secret/cloud health checks.",
      processes: "List MicroForge TUI and helper processes.",
      "stop:helpers": "Stop MicroForge helper processes while preserving TUI sessions by default.",
      "safety:secrets": "Scan generated files for key-like secrets.",
      "safety:cloud": "Show cloud detection/completion guardrail status.",
      "surface:validate": "Validate a SurfaceSpec file.",
      "surface:sample": "Generate and validate a sample SurfaceSpec.",
      "surface:latest": "Show the latest SurfaceSpec output summary.",
      "surface:preview": "Preview a SurfaceSpec summary.",
      "surface:compare": "Compare two SurfaceSpec outputs, or latest two.",
      "surface:export": "Copy a validated SurfaceSpec into scratch/review/ready-for-compiler.",
      chat: "Chat with a selected provider: --message <text> --provider <auto|provider>.",
      "context:recent": "List recent Shared Context Cache cards.",
      "context:search": "Search Shared Context Cache cards: npm run context:search -- \"php validation\"",
      "context:card": "Show one Shared Context Cache card by card_id.",
      "context:rebuild": "Rebuild the Shared Context Cache keyword index.",
      "context:test": "Run a local Shared Context Cache smoke test.",
      "context:health": "Check Shared Context Cache health.",
      "context:prune": "Prune old context cards: --max 200.",
      "context:compact": "Compact oversized context cards and add schema versions.",
      "chat:fidelity:test": "Run chat shared-context answer fidelity tests.",
      "hardening:test": "Run MicroForge v0.1 hardening regression suite.",
      "hardening:report": "Write MicroForge v0.1 hardening reports.",
      "terminal:check": "Check PTY dependency, terminal command paths, and live terminal sessions.",
      "terminal:smoke": "Run a localhost bridge WebSocket PTY smoke test.",
      "terminal:sessions": "List live MicroForge terminal sessions.",
      "terminal:cleanup": "Close MicroForge-owned terminal sessions.",
      "app-layer:validate": "Validate the canonical application-layer registry.",
      "app-layer:health": "Run application-layer health checks.",
      "app-layer:drift": "Check registry drift against Ollama, Pi, and MicroForge provider config.",
      "app-layer:test": "Run application-layer registry and vertical-flow tests.",
      "app-layer:chat-grounding:test": "Run a mock Chat task that must use canonical application-layer grounding.",
      "app-layer:sync:check": "Dry-run worker/provider/Pi sync checks.",
      "app-layer:sync:dry-run": "Dry-run worker/provider/Pi sync checks.",
      "app-layer:sync:apply": "Apply safe Pi model sync changes with backup; provider config remains read-only.",
      "ornith:inventory": "Inspect the installed Ornith base model and hardened MicroForge worker tag.",
      "ornith:build": "Create or refresh ornith-microforge:v2 from models/ornith-microforge/Modelfile.v2.",
      "ornith:test": "Run a live 8K Ornith coding-worker contract test. Requires --live.",
      "gemma4:inventory": "Inspect Gemma 4 remote/local tags, Ollama runtime support, and the hardened worker tag.",
      "gemma4:build": "Create or refresh gemma4-surface-briefing:v1 from models/gemma4-surface-briefing/Modelfile.v1.",
      "gemma4:test": "Run a live Gemma 4 SurfaceSpec contract test. Requires --live.",
      "gemma4:compare": "Compare Gemma 4 against existing local workers on one SurfaceSpec task. Requires --live.",
      "deepseek:inventory": "Inspect the installed DeepSeek base model and hardened MicroForge worker tag.",
      "deepseek:build": "Create or refresh deepseek-microforge:v1 from models/deepseek-microforge/Modelfile.v1.",
      "deepseek:test": "Run a live DeepSeek chat smoke test. Requires --live.",
      "social:generate": "Generate the next source-bound social post draft; no topic or platform is supplied.",
      "@@MicroForgeSocialEngine GenerateNextCanonicalPost": "Canonical no-input trigger for the next social post draft.",
      "social:health": "Check social-content source, concept, and publication state.",
      "social:ledger": "Show the social-content publication ledger.",
      "social:test": "Run the non-mutating social-content contract test.",
      "social:dispatch:test": "Verify the exact composer macro bypasses ordinary Chat and dispatches to Social Engine.",
      task: "Run a task: --type <task-type> --provider <auto|provider> --input <json>",
      validate: "Validate an output file: npm run validate -- scratch/outputs/file.ext",
      receipt: "Find or create a receipt for an output file."
    },
    projectRoot: PROJECT_ROOT
  };
}

async function main() {
  const { command, args } = parseArgs(process.argv);

  if (["help", "--help", "-h"].includes(command)) {
    printJson(help());
    return;
  }

  if (command === "inspect") {
    printJson(await inspectProvidersAndWriteReports());
    return;
  }

  if (command === "test:providers") {
    printJson(await runProviderSmokeTests());
    return;
  }

  if (command === "test:apfel") {
    printJson(await runApfelTests());
    return;
  }

  if (command === "serve:apfel") {
    printJson(await serveApfel({ check: Boolean(args.check), port: args.port || null }));
    return;
  }

  if (command === "apfel:hardening") {
    printJson(await runApfelFoundationHardeningPass());
    return;
  }

  if (command === "health") {
    printJson(await hardeningHealth());
    return;
  }

  if (command === "processes") {
    printJson(await listMicroForgeProcesses());
    return;
  }

  if (command === "stop:helpers") {
    printJson(await stopMicroForgeHelperProcesses({ includeTui: Boolean(args["include-tui"]) }));
    return;
  }

  if (command === "safety:secrets") {
    printJson(await scanGeneratedFilesForSecrets());
    return;
  }

  if (command === "safety:cloud") {
    printJson(cloudSafetyStatus());
    return;
  }

  if (command === "surface:validate") {
    const outputPath = args._[0] || args.file || args.output;
    if (!outputPath) throw new Error("surface:validate requires a SurfaceSpec JSON file path");
    printJson(await surfaceValidate(outputPath));
    return;
  }

  if (command === "surface:sample") {
    printJson(await surfaceSample());
    return;
  }

  if (command === "surface:latest") {
    printJson(await surfaceLatest());
    return;
  }

  if (command === "surface:preview") {
    const outputPath = args._[0] || args.file || args.output || null;
    printJson(await surfacePreview(outputPath));
    return;
  }

  if (command === "surface:compare") {
    printJson(await surfaceCompare(args._[0] || args.left || null, args._[1] || args.right || null));
    return;
  }

  if (command === "surface:export") {
    const outputPath = args._[0] || args.file || args.output;
    if (!outputPath) throw new Error("surface:export requires a SurfaceSpec JSON file path");
    printJson(await surfaceExport(outputPath));
    return;
  }

  if (command === "chat") {
    const message = args.message || args._.join(" ") || await readPipedStdin();
    if (!message) throw new Error("chat requires --message <text>, positional text, or piped stdin");
    const socialResult = await dispatchSocialEngineCommand(message, { provider: args["social-provider"] || undefined });
    if (socialResult) {
      printJson({
        ...socialResult,
        status: socialResult.validation?.status || (socialResult.ok ? "passed" : "failed"),
        validationStatus: socialResult.validation?.status || "failed",
        taskType: "social-content",
        socialEngine: {
          status: socialResult.validation?.status || "failed",
          label: "Social Engine",
          result: "canonical post generated",
          selectedAudience: socialResult.selectedAudience,
          selectedConcept: socialResult.architectureConcept,
          approvalStatus: socialResult.approvalStatus,
          publicationStatus: socialResult.publicationStatus,
          receiptPath: socialResult.receiptPath || null
        }
      });
      return;
    }
    const provider = normalizeProviderName(args.provider || "auto");
    const useContext = args["no-context"] ? false : args["use-context"] ? true : undefined;
    const task = {
      task_id: `chat_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "chat",
      preferred_provider: provider,
      fallback_policy: args.fallback || args.fallback_policy || "local_only",
      input: {
        message,
        context: args.context || undefined,
        use_shared_context: useContext,
        context_scope: args.scope || undefined,
        context_top_k: args.top_k || args.topK || undefined
      },
      output_contract: {
        format: "markdown",
        required_keys: []
      },
      constraints: ["Use the router chat system prompt", "Keep the answer practical and on-brand"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: args.save_as || "chat"
    };
    printJson(await runTask(task, {
      provider,
      type: "chat"
    }));
    return;
  }

  if (command === "social:generate" || (command === "@@MicroForgeSocialEngine" && args._[0] === "GenerateNextCanonicalPost")) {
    printJson(await generateNextSocialPost({ provider: args.provider || undefined }));
    return;
  }

  if (command === "social:health") {
    printJson(await socialContentHealth());
    return;
  }

  if (command === "social:ledger") {
    const state = await loadSocialContentState();
    printJson({ ok: true, ledgerPath: state.ledger ? "application-layer/social-content/state/publication-ledger.v1.json" : null, ledger: state.ledger });
    return;
  }

  if (command === "social:test") {
    const result = await generateNextSocialPost({ provider: "mock", dryRun: true });
    const post = String(result.post || "");
    const passed = Boolean(
      result.ok &&
      result.dryRun &&
      result.validation?.ok &&
      result.approvalStatus === "approval_required" &&
      result.publicationStatus === "draft_not_published" &&
      !/microforge/i.test(post)
    );
    printJson({ ok: passed, test: "social-content-contract", result });
    return;
  }

  if (command === "context:recent") {
    printJson({ ok: true, cards: await recentContextCards(Number(args.limit || args.n || 10)) });
    return;
  }

  if (command === "context:search") {
    const query = args.query || args._.join(" ");
    if (!query) throw new Error("context:search requires a query");
    printJson({ ok: true, query, cards: await searchContextCards(query, { topK: Number(args.limit || args.top_k || 5) }) });
    return;
  }

  if (command === "context:card") {
    const cardId = args.card || args.id || args._[0];
    if (!cardId) throw new Error("context:card requires a card_id");
    const card = await getContextCard(cardId);
    printJson({ ok: Boolean(card), card });
    return;
  }

  if (command === "context:rebuild") {
    printJson(await rebuildContextCache());
    return;
  }

  if (command === "context:health") {
    const result = await contextCacheHealth();
    const receiptPath = path.join(PROJECT_ROOT, "receipts", `context-cache-health-test-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
    await fs.mkdir(path.dirname(receiptPath), { recursive: true });
    await fs.writeFile(receiptPath, [
      "# Context Cache Health Test Receipt",
      "",
      `Timestamp: ${new Date().toISOString()}`,
      `Card count: ${result.cardCount}`,
      `Safe cards: ${result.safeCardCount}`,
      `Missing artifacts: ${result.missingArtifacts.length}`,
      `Missing receipts: ${result.missingReceipts.length}`
    ].join("\n") + "\n", "utf8");
    printJson({ ...result, receiptPath });
    return;
  }

  if (command === "context:prune") {
    printJson(await pruneContext({
      maxCards: Number(args.max || args.limit || 200),
      dryRun: args["dry-run"] !== false && args.apply !== true
    }));
    return;
  }

  if (command === "context:compact") {
    printJson(await compactContext({
      maxSummaryChars: Number(args.max_chars || args.maxChars || 900),
      dryRun: args["dry-run"] !== false && args.apply !== true
    }));
    return;
  }

  if (command === "context:test") {
    const providerStatuses = {
      mock: {
        provider: "mock",
        canRun: true,
        installed: true,
        mode: "deterministic",
        model: "mock-contract-fixture"
      }
    };
    const learning = await runTask({
      task_id: `context_test_learning_lab_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "learning-lab",
      preferred_provider: "mock",
      fallback_policy: "none",
      input: {
        topic: "PHP form validation",
        language: "php",
        instruction: "Explain a minimal validator for name, phone, email, and timeline fields."
      },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Create a compact learning note"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "context-test-learning-lab"
    }, { providerStatuses, type: "learning-lab", provider: "mock" });
    const cards = await searchContextCards("PHP form validation name phone email timeline", { topK: 5 });
    const chat = await runTask({
      task_id: `context_test_chat_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "chat",
      preferred_provider: "mock",
      fallback_policy: "none",
      input: {
        message: "Explain the PHP validator from Learning Lab.",
        use_shared_context: true
      },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Use retrieved context if relevant"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "context-test-chat"
    }, { providerStatuses, type: "chat", provider: "mock" });
    printJson({
      ok: Boolean(
        learning.ok &&
        cards.some((card) => card.mode === "learning-lab") &&
        chat.retrievedContextCards.some((card) => card.mode === "learning-lab")
      ),
      learning,
      retrievedLearningCards: cards.filter((card) => card.mode === "learning-lab"),
      chat
    });
    return;
  }

  if (command === "hardening:test") {
    const result = await runHardeningRegressionSuite();
    await writeHardeningReports(result);
    printJson(result);
    return;
  }

  if (command === "hardening:report") {
    printJson(await writeHardeningReports());
    return;
  }

  if (command === "terminal:check") {
    printJson(await terminalCheck());
    return;
  }

  if (command === "terminal:smoke") {
    printJson(await terminalSmoke({ port: args.port || undefined }));
    return;
  }

  if (command === "terminal:sessions") {
    printJson(await terminalSessions());
    return;
  }

  if (command === "terminal:cleanup") {
    printJson(await terminalCleanup());
    return;
  }

  if (command === "app-layer:validate") {
    const registry = await loadRegistry({ failClosed: false });
    const result = {
      ok: registry.validation.ok,
      applicationLayerVersion: registry.applicationLayerVersion,
      objectCounts: Object.fromEntries(Object.entries(registry.objects).map(([type, objects]) => [type, objects.length])),
      relationshipCount: registry.relationships.length,
      status: registry.validation.status,
      errors: registry.validation.errors,
      capabilities: registry.validation.capabilities
    };
    result.receiptPath = await writeApplicationLayerReceipt("application-layer-validation", result);
    printJson(result);
    return;
  }

  if (command === "app-layer:health") {
    const result = await applicationLayerHealth();
    result.receiptPath = await writeApplicationLayerReceipt("application-layer-health", result);
    printJson(result);
    return;
  }

  if (command === "app-layer:drift" || command === "app-layer:sync:check" || command === "app-layer:sync:dry-run") {
    const result = await runWorkerRegistrySync({ apply: false });
    printJson(result);
    return;
  }

  if (command === "app-layer:sync:apply") {
    const result = await runWorkerRegistrySync({ apply: true });
    printJson(result);
    return;
  }

  if (command === "app-layer:test") {
    const health = await applicationLayerHealth();
    const sync = await runWorkerRegistrySync({ apply: false });
    const surfaceFlow = await runSurfaceSpecToArtifactFlow({
      compile: args.compile === true || args.compile === "true"
    });
    const agentFlow = await runAgentToTestedChangeFlow();
    const reports = await writeApplicationLayerReports({ health, sync, surfaceFlow, agentFlow });
    printJson({
      ok: Boolean(health.ok && sync.ok && surfaceFlow.ok && agentFlow.ok && reports.ok),
      capabilityStates: {
        inventory: sync.ok ? "verified" : "incomplete",
        doctor: surfaceFlow.webmnemDoctor?.state || "not-executed",
        compilation: surfaceFlow.compile?.skipped ? "not-executed" : surfaceFlow.compile?.ok === true ? "verified" : "unverified",
        agent: agentFlow.classification,
        agentProbe: agentFlow.probeState || "not-executed"
      },
      health,
      sync,
      surfaceFlow,
      agentFlow,
      reports
    });
    return;
  }

  if (command === "app-layer:chat-grounding:test") {
    const providerStatuses = {
      mock: {
        provider: "mock",
        tier: 9,
        role: "explicit deterministic fallback for contract testing",
        installed: true,
        available: true,
        canRun: true,
        mode: "deterministic",
        command: null,
        commandPath: null,
        endpoint: null,
        model: "mock-contract-fixture",
        notes: ["Application-layer chat grounding smoke fixture."]
      }
    };
    const chat = await runTask({
      task_id: `app_layer_chat_grounding_test_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "chat",
      preferred_provider: "mock",
      fallback_policy: "none",
      input: {
        message: "What is the application layer in this app?",
        use_shared_context: false
      },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Use canonical application-layer grounding"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "app-layer-chat-grounding-test"
    }, {
      providerStatuses,
      type: "chat",
      provider: "mock",
      useContext: false,
      maxAttemptsPerProvider: 1
    });
    printJson({
      ok: Boolean(
        chat.applicationLayerGrounding?.used &&
        chat.applicationLayerGrounding?.objectCount > 0 &&
        chat.mustMentionTerms?.includes("application layer") &&
        chat.mustMentionTerms?.includes("registry") &&
        chat.ok
      ),
      chat
    });
    return;
  }

  if (command === "ornith:inventory") {
    printJson(await inventoryOrnithWorker());
    return;
  }

  if (command === "ornith:build") {
    printJson(await buildOrnithWorker());
    return;
  }

  if (command === "ornith:test") {
    const liveRequested = args.live === true || args.live === "true" || process.env.ORNITH_RUN_LIVE_TEST === "1";
    if (!liveRequested) {
      const report = await writeOrnithWorkerTestReport({
        ran: false,
        ok: false,
        provider: "ornith",
        model: ORNITH_WORKER_MODEL,
        error: "ornith:test is live and requires --live or ORNITH_RUN_LIVE_TEST=1."
      });
      printJson({
        ok: false,
        error: "ornith:test is live and requires --live or ORNITH_RUN_LIVE_TEST=1.",
        ...report
      });
      return;
    }

    process.env.ORNITH_ENABLE_LIVE = "true";
    process.env.ORNITH_ALLOW_HEAVY = "1";
    process.env.ORNITH_DEFAULT_MODEL = args.model || process.env.ORNITH_DEFAULT_MODEL || ORNITH_WORKER_MODEL;
    process.env.ORNITH_NUM_CTX = String(args.num_ctx || args.numCtx || process.env.ORNITH_NUM_CTX || 8192);
    process.env.ORNITH_NUM_PREDICT = String(args.num_predict || args.numPredict || process.env.ORNITH_NUM_PREDICT || 700);
    process.env.ORNITH_KEEP_ALIVE = args.keep_alive || args.keepAlive || process.env.ORNITH_KEEP_ALIVE || "30m";
    process.env.ORNITH_TIMEOUT_MS = String(args.timeout || args.timeoutMs || process.env.ORNITH_TIMEOUT_MS || 240000);

    const providerStatuses = await detectAllProviders();
    const result = await runTask({
      task_id: `ornith_microforge_8k_php_validator_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "php-validator",
      preferred_provider: "ornith",
      preferred_model: process.env.ORNITH_DEFAULT_MODEL,
      fallback_policy: "none",
      input: {
        instruction: "Create one standalone PHP function validateLeadInput(array $input): array. It must validate name, phone, email, property_address, selling_timeline, and notes. Return ['ok' => bool, 'errors' => array].",
        language: "php",
        purpose: "MicroForge Ornith coding-worker 8K contract test"
      },
      output_contract: { format: "php", required_keys: [] },
      constraints: [
        "Return PHP code only",
        "Begin with <?php",
        "Use one function named validateLeadInput",
        "Do not write files",
        "Do not include markdown"
      ],
      validation: ["php_opening_tag", "php_lint", "no_markdown", "no_chatty_explanation"],
      save_as: "ornith-microforge-8k-php-validator"
    }, {
      providerStatuses,
      provider: "ornith",
      model: process.env.ORNITH_DEFAULT_MODEL,
      type: "php-validator",
      maxAttemptsPerProvider: 1
    });
    const report = await writeOrnithWorkerTestReport({
      ran: true,
      ok: Boolean(result.ok),
      provider: result.providerSelected || "ornith",
      model: result.modelOrEndpointUsed || process.env.ORNITH_DEFAULT_MODEL,
      outputPath: result.outputPath || null,
      receiptPath: result.receiptPath || null,
      error: result.error || result.errors?.join("; ") || null
    });
    printJson({
      ok: Boolean(result.ok),
      result,
      ...report
    });
    return;
  }

  if (command === "gemma4:inventory") {
    printJson(await inventoryGemma4Worker());
    return;
  }

  if (command === "deepseek:inventory") {
    printJson(await inventoryDeepSeekWorker());
    return;
  }

  if (command === "deepseek:build") {
    printJson(await buildDeepSeekWorker());
    return;
  }

  if (command === "deepseek:test") {
    const liveRequested = args.live === true || args.live === "true" || process.env.DEEPSEEK_RUN_LIVE_TEST === "1";
    if (!liveRequested) {
      printJson({ ok: false, error: "deepseek:test is live and requires --live or DEEPSEEK_RUN_LIVE_TEST=1." });
      return;
    }
    process.env.DEEPSEEK_ENABLE_LIVE = "true";
    process.env.DEEPSEEK_MODEL = args.model || process.env.DEEPSEEK_MODEL || DEEPSEEK_WORKER_MODEL;
    process.env.DEEPSEEK_NUM_CTX = String(args.num_ctx || args.numCtx || process.env.DEEPSEEK_NUM_CTX || 8192);
    process.env.DEEPSEEK_NUM_PREDICT = String(args.num_predict || args.numPredict || process.env.DEEPSEEK_NUM_PREDICT || 800);
    process.env.DEEPSEEK_KEEP_ALIVE = args.keep_alive || args.keepAlive || process.env.DEEPSEEK_KEEP_ALIVE || "30m";
    process.env.DEEPSEEK_TIMEOUT_MS = String(args.timeout || args.timeoutMs || process.env.DEEPSEEK_TIMEOUT_MS || 240000);
    const providerStatuses = await detectAllProviders();
    const result = await runTask({
      task_id: `deepseek_microforge_chat_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "chat",
      preferred_provider: "deepseek",
      preferred_model: process.env.DEEPSEEK_MODEL,
      fallback_policy: "none",
      input: {
        instruction: "Explain how MicroForge separates the routing layer from the application layer in plain English. Keep it concise and do not invent capabilities.",
        use_shared_context: true
      },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Answer in plain English", "Use supplied MicroForge context", "Do not include code unless needed"],
      validation: ["chat_answer_fidelity", "chat_style_fidelity"],
      save_as: "deepseek-microforge-chat-smoke"
    }, { providerStatuses, provider: "deepseek", model: process.env.DEEPSEEK_MODEL, type: "chat", maxAttemptsPerProvider: 1 });
    printJson({ ok: Boolean(result.ok), model: process.env.DEEPSEEK_MODEL, result });
    return;
  }

  if (command === "gemma4:build") {
    printJson(await buildGemma4Worker());
    return;
  }

  if (command === "gemma4:test" || command === "gemma4:compare") {
    const liveRequested = args.live === true || args.live === "true" || process.env.GEMMA4_RUN_LIVE_TEST === "1";
    if (!liveRequested) {
      const report = await writeGemma4WorkerTestReport({
        ran: false,
        ok: false,
        provider: "gemma4_surface",
        model: GEMMA4_WORKER_MODEL,
        error: `${command} is live and requires --live or GEMMA4_RUN_LIVE_TEST=1.`
      });
      printJson({
        ok: false,
        error: `${command} is live and requires --live or GEMMA4_RUN_LIVE_TEST=1.`,
        ...report
      });
      return;
    }

    process.env.GEMMA4_SURFACE_ENABLE_LIVE = "true";
    process.env.GEMMA4_SURFACE_MODEL = args.model || process.env.GEMMA4_SURFACE_MODEL || GEMMA4_WORKER_MODEL;
    process.env.GEMMA4_SURFACE_NUM_CTX = String(args.num_ctx || args.numCtx || process.env.GEMMA4_SURFACE_NUM_CTX || 8192);
    process.env.GEMMA4_SURFACE_NUM_PREDICT = String(args.num_predict || args.numPredict || process.env.GEMMA4_SURFACE_NUM_PREDICT || 3200);
    process.env.GEMMA4_SURFACE_KEEP_ALIVE = args.keep_alive || args.keepAlive || process.env.GEMMA4_SURFACE_KEEP_ALIVE || "30m";
    process.env.GEMMA4_SURFACE_TIMEOUT_MS = String(args.timeout || args.timeoutMs || process.env.GEMMA4_SURFACE_TIMEOUT_MS || 360000);

    const providersToRun = command === "gemma4:compare"
      ? ["gemma4_surface", "factforge_qwen_v3_8k", "ornith"]
      : ["gemma4_surface"];
    const comparisonRows = [];
    let primaryResult = null;
    const testStartedAt = new Date().toISOString();

    for (const providerName of providersToRun) {
      const providerStatuses = await detectAllProviders();
      const provider = normalizeProviderName(providerName);
      if (!providerStatuses[provider]?.canRun) {
        comparisonRows.push({
          provider,
          ok: false,
          model: providerStatuses[provider]?.model || null,
          note: providerStatuses[provider]?.notes?.[0] || "provider unavailable"
        });
        continue;
      }
      const result = await runTask({
        task_id: `${provider}_gemma4_surface_spec_contract_${new Date().toISOString().replace(/[:.]/g, "-")}`,
        task_type: "surface-spec",
        preferred_provider: provider,
        preferred_model: provider === "gemma4_surface" ? process.env.GEMMA4_SURFACE_MODEL : providerStatuses[provider]?.model,
        fallback_policy: "none",
        input: {
          instruction: "Create a complete SurfaceSpec v0.1 JSON fragment for a real estate seller lead capture form. It must include fields for name, phone, email, property address, selling timeline, budget, and notes. Include validation rules, sections, submit action, receipt, security boundaries, compiler targets, and metadata.",
          audience: "real estate seller leads",
          purpose: "compiler-ready SurfaceSpec contract test",
          requested_fields: ["name", "phone", "email", "property address", "selling timeline", "budget", "notes"]
        },
        output_contract: { format: "json", required_keys: [] },
        constraints: [
          "Return JSON only",
          "Use SurfaceSpec v0.1 required keys",
          "Preserve every requested field",
          "Do not include markdown"
        ],
        validation: ["surface_spec_schema", "request_fidelity", "no_markdown"],
        save_as: `${provider}-gemma4-surface-spec-contract`
      }, {
        providerStatuses,
        provider,
        model: provider === "gemma4_surface" ? process.env.GEMMA4_SURFACE_MODEL : providerStatuses[provider]?.model,
        type: "surface-spec",
        maxAttemptsPerProvider: 1
      });
      if (!primaryResult && provider === "gemma4_surface") primaryResult = result;
      comparisonRows.push({
        provider,
        ok: Boolean(result.ok),
        model: result.modelOrEndpointUsed || providerStatuses[provider]?.model || null,
        outputPath: result.outputPath || null,
        receiptPath: result.receiptPath || null,
        note: result.ok ? "SurfaceSpec validation passed" : result.error || result.nextAction || "failed"
      });
    }

    const mtpEvidence = await collectGemma4MtpEvidence(testStartedAt);
    const report = await writeGemma4WorkerTestReport({
      ran: true,
      ok: Boolean(primaryResult?.ok),
      provider: primaryResult?.providerSelected || "gemma4_surface",
      model: primaryResult?.modelOrEndpointUsed || process.env.GEMMA4_SURFACE_MODEL,
      outputPath: primaryResult?.outputPath || null,
      receiptPath: primaryResult?.receiptPath || null,
      mtpEvidence,
      error: primaryResult?.error || primaryResult?.nextAction || null
    }, { rows: comparisonRows });
    printJson({
      ok: Boolean(primaryResult?.ok),
      result: primaryResult,
      comparison: comparisonRows,
      mtpEvidence,
      ...report
    });
    return;
  }

  if (command === "chat:fidelity:test") {
    const learningCard = {
      card_id: "fixture_learning_lab_php_validator",
      timestamp: new Date().toISOString(),
      mode: "learning-lab",
      task_type: "learning-lab",
      provider: "fixture",
      title: "PHP validator for real estate lead capture",
      summary: "Learning Lab topic: PHP validator for real estate lead capture. Request: Explain a minimal PHP validator for name, phone, email, property address, selling timeline, and notes fields.",
      tags: ["learning-lab", "php"],
      language: "php",
      artifact_path: "/fixture/learning-lab/php-validator.md",
      receipt_path: "/fixture/receipts/php-validator.json",
      validation_status: "passed",
      repair_status: "none",
      safe_for_context: true,
      project_id: "local-micro-worker-router"
    };
    const badAnswer = "It checks name, phone, email, and property address.";
    const badValidation = await validateChatAnswerFidelity({
      originalUserMessage: "Explain the PHP validator from Learning Lab in plain English",
      retrievedContextCards: [learningCard],
      chatAnswer: badAnswer
    });
    const deterministic = appendDeterministicContextNote(badAnswer, badValidation.missingTerms);
    const deterministicValidation = await validateChatAnswerFidelity({
      originalUserMessage: "Explain the PHP validator from Learning Lab in plain English",
      retrievedContextCards: [learningCard],
      chatAnswer: deterministic.output
    });
    const qwenStatus = await detectQwenSmall();
    const provider = qwenStatus.canRun ? "qwen_small" : "mock";
    const providerStatuses = qwenStatus.canRun ? { qwen_small: qwenStatus } : {
      mock: {
        provider: "mock",
        canRun: true,
        installed: true,
        mode: "deterministic",
        model: "mock-contract-fixture"
      }
    };
    const chat = await runTask({
      task_id: `chat_fidelity_test_${new Date().toISOString().replace(/[:.]/g, "-")}`,
      task_type: "chat",
      preferred_provider: provider,
      fallback_policy: "none",
      input: {
        message: "Explain the PHP validator from Learning Lab in plain English",
        use_shared_context: true
      },
      output_contract: { format: "markdown", required_keys: [] },
      constraints: ["Use retrieved context and preserve must-mention fields"],
      validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
      save_as: "chat-fidelity-test"
    }, {
      providerStatuses,
      type: "chat",
      provider,
      contextCards: [learningCard],
      maxAttemptsPerProvider: 1
    });
    const reportPath = await writeChatAnswerFidelityReport({
      qwenSmallLoopOk: Boolean(chat.ok && ["passed", "repaired"].includes(chat.chatFidelity?.finalFidelityStatus))
    });
    printJson({
      ok: Boolean(
        !badValidation.ok &&
        badValidation.missingTerms.includes("selling timeline") &&
        badValidation.missingTerms.includes("notes") &&
        deterministicValidation.ok &&
        chat.ok &&
        ["passed", "repaired"].includes(chat.chatFidelity?.finalFidelityStatus)
      ),
      provider,
      badValidation,
      deterministicValidation,
      chat,
      reportPath
    });
    return;
  }

  if (command === "task") {
    if (!args.input) {
      throw new Error("task requires --input <task-json>");
    }
    const rawTask = await readJson(args.input);
    const result = await runTask(rawTask, {
      type: args.type || rawTask.task_type,
      provider: normalizeProviderName(args.provider || rawTask.preferred_provider || "auto"),
      useContext: args["use-context"] ? true : args["no-context"] ? false : undefined,
      contextTopK: args.top_k || args.topK || undefined,
      contextScope: args.scope || undefined
    });
    printJson(result);
    return;
  }

  if (command === "validate") {
    const outputPath = args._[0] || args.file || args.output;
    if (!outputPath) {
      throw new Error("validate requires an output file path");
    }
    const result = await validateOutputFile(path.resolve(PROJECT_ROOT, outputPath), args.type || null);
    printJson(result);
    return;
  }

  if (command === "receipt") {
    const outputPath = args._[0] || args.file || args.output;
    if (!outputPath) {
      throw new Error("receipt requires an output file path");
    }
    const absoluteOutputPath = path.resolve(PROJECT_ROOT, outputPath);
    const existing = await findReceiptForOutput(absoluteOutputPath);
    if (existing) {
      printJson({ ok: true, receiptPath: existing.receiptPath, receipt: existing.receipt });
      return;
    }
    const created = await createManualReceiptForOutput(absoluteOutputPath, args.type || null);
    printJson({ ok: created.receipt.validationStatus === "passed", ...created });
    return;
  }

  printJson({
    ok: false,
    error: `Unknown command: ${sanitizeText(command)}`,
    commands: help().commands
  });
}

main().catch((error) => {
  printJson({
    ok: false,
    error: sanitizeText(error?.message || String(error))
  });
  process.exitCode = 1;
});
