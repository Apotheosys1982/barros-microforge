import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { detectAllProviders, PROJECT_ROOT, runTask } from "./router.js";
import { hardeningHealth, compactContext, pruneContext } from "./hardening.js";
import { listMicroForgeProcesses, stopMicroForgeHelperProcesses } from "./process-control.js";
import { cloudSafetyStatus, scanGeneratedFilesForSecrets } from "./safety.js";
import {
  contextCacheHealth,
  getContextCard,
  recentContextCards,
  rebuildContextCache,
  searchContextCards
} from "./context/contextCache.js";
import { surfaceCompare, surfaceExport, surfaceLatest, surfacePreview } from "./surface-tools.js";
import { makeSurfaceSpecTask } from "./contracts/surfaceSpecContract.js";
import { getOutputContract } from "./contracts/outputContracts.js";
import { normalizeProviderName } from "./providers/types.js";
import { readJsonBody, readSafeArtifact, safeJson, resolveProjectFile } from "./bridge-security.js";
import { getTerminalBridgeToken } from "./terminal/terminalSecurity.js";
import { terminalSessionManager, TERMINAL_SESSION_LIMIT } from "./terminal/terminalSessionManager.js";
import { applicationLayerHealth } from "./application-layer/healthResolver.js";
import { runWorkerRegistrySync } from "./application-layer/sync/workerRegistrySync.js";
import { loadLocalProviderEnv } from "./local-env.js";
import { dispatchSocialEngineCommand, generateNextSocialPost, loadSocialContentState, socialContentHealth } from "./application-layer/socialContentEngine.js";

const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const MICROFORGE_SITE_URL = "https://microforge-video-briefing.netlify.app";
const execFileAsync = promisify(execFile);

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

async function listReceiptFiles(limit = 50) {
  const entries = await fs.readdir(RECEIPTS_DIR, { withFileTypes: true }).catch(() => []);
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!/\.(json|md)$/i.test(entry.name)) continue;
    const filePath = path.join(RECEIPTS_DIR, entry.name);
    const stat = await fs.stat(filePath);
    files.push({
      name: entry.name,
      path: filePath,
      relativePath: path.relative(PROJECT_ROOT, filePath),
      size: stat.size,
      modifiedAt: stat.mtime.toISOString()
    });
  }
  return files
    .sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)))
    .slice(0, Number(limit || 50));
}

async function receiptLatest() {
  const receipts = await listReceiptFiles(1);
  if (!receipts.length) return { ok: true, receipt: null, artifact: null };
  return {
    ok: true,
    receipt: receipts[0],
    artifact: await readSafeArtifact(receipts[0].path)
  };
}

async function openMicroForgeSite() {
  if (process.platform !== "darwin") {
    return {
      ok: false,
      error: "Opening the site from the desktop shell is currently implemented for macOS.",
      url: MICROFORGE_SITE_URL
    };
  }
  await execFileAsync("open", [MICROFORGE_SITE_URL], { timeout: 5000 });
  return { ok: true, url: MICROFORGE_SITE_URL };
}

function baseTask({ taskType, provider, model, fallbackPolicy, input, saveAs, useContext }) {
  const contract = getOutputContract(taskType);
  return {
    task_id: `${taskType}_${stamp()}`,
    task_type: taskType,
    preferred_provider: normalizeProviderName(provider || "auto"),
    preferred_model: model || null,
    fallback_policy: fallbackPolicy || "local_only",
    input: {
      ...(input || {}),
      use_shared_context: useContext
    },
    output_contract: {
      format: contract.outputFormat,
      required_keys: contract.requiredKeys
    },
    constraints: [],
    validation: ["non_empty_output", "no_secrets", "no_credential_requests"],
    save_as: saveAs || taskType
  };
}

const taskTypes = new Set(Object.keys(JSON.parse(
  await fs.readFile(path.join(PROJECT_ROOT, "config/task-types.json"), "utf8")
)));
function reject(message) { throw Object.assign(new Error(message), {statusCode: 403}); }
function projectId(value) {
  if (value == null) return "local-micro-worker-router";
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value)) reject("Invalid project scope");
  return value;
}
function projectScope(body) {
  if (body.contextScope && !["project", "session"].includes(body.contextScope)) reject("Unsupported bridge context scope");
  return { project_id: projectId(body.projectId ?? body.project_id), context_scope: body.contextScope || "project" };
}

async function runChat(body) {
  projectScope(body);
  const socialResult = await dispatchSocialEngineCommand(body.message, {
    dryRun: body.socialDryRun === true,
    provider: body.socialProvider || undefined
  });
  if (socialResult) {
    return {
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
    };
  }
  const task = baseTask({
    taskType: "chat",
    provider: body.provider,
    model: body.model,
    fallbackPolicy: body.fallbackPolicy,
    useContext: body.useContext ?? body.use_shared_context ?? true,
    saveAs: "desktop-chat",
    input: {
      message: body.message || "",
      ...projectScope(body),
      context_top_k: body.contextTopK || 5
    }
  });
  task.constraints = ["Use the router chat system prompt", "Keep the answer practical and on-brand"];
  return runTask(task, { provider: task.preferred_provider, type: "chat" });
}

async function runLearning(body) {
  const instruction = body.instruction || body.topic || "Explain a compact local MicroForge concept.";
  const task = baseTask({
    taskType: "learning-lab",
    provider: body.provider,
    model: body.model,
    fallbackPolicy: body.fallbackPolicy,
    useContext: body.useContext ?? true,
    saveAs: "desktop-learning-lab",
    input: {
      topic: body.topic || instruction,
      language: body.language || null,
      instruction,
      ...projectScope(body)
    }
  });
  task.constraints = ["Create a compact learning note", "Write a context card when complete"];
  return runTask(task, { provider: task.preferred_provider, type: "learning-lab" });
}

async function runSnippet(body) {
  const taskType = body.snippetType || body.taskType || "php-validator";
  if (!taskTypes.has(taskType)) reject("Unsupported task");
  const instruction = body.instruction || `Create a minimal ${taskType} snippet.`;
  const task = baseTask({
    taskType,
    provider: body.provider,
    model: body.model,
    fallbackPolicy: body.fallbackPolicy,
    useContext: body.useContext ?? false,
    saveAs: "desktop-snippet",
    input: {
      instruction,
      language: body.language || (taskType.startsWith("php") ? "php" : null),
      ...projectScope(body)
    }
  });
  task.constraints = ["Respect the output contract", "Do not include secrets"];
  return runTask(task, { provider: task.preferred_provider, type: taskType });
}

async function runSurface(body) {
  const task = makeSurfaceSpecTask({
    instruction: body.instruction || body.natural_language_request || "",
    provider: normalizeProviderName(body.provider || "auto"),
    fallbackPolicy: body.fallbackPolicy || "local_only",
    saveAs: "desktop-surface-spec"
  });
  task.input.use_shared_context = bool(body.useContext, false);
  Object.assign(task.input, projectScope(body));
  task.preferred_model = body.model || null;
  return runTask(task, { provider: task.preferred_provider, type: "surface-spec" });
}

async function surfaceInput(file) {
  if (!file) return file;
  const absolute = resolveProjectFile(file);
  if (await fs.realpath(absolute) !== absolute || path.extname(absolute) !== ".json") reject("Expected a local JSON artifact");
  return absolute;
}

async function runGenericTask(body) {
  if (body.task) {
    const { task_type: type, input = {} } = body.task;
    if (!taskTypes.has(type) || !input || typeof input !== "object" || Array.isArray(input)) reject("Unsupported task");
    if ("shared_context_cards" in input || input.context_scope === "all") reject("Untrusted context override");
    // Rebuild paths and output contracts on the host. Never execute a caller's raw task object.
    const requested = projectId(body.projectId ?? input.project_id);
    if (input.project_id != null && input.project_id !== requested) reject("Conflicting project scope");
    const task = baseTask({ taskType: type, provider: body.provider || body.task.preferred_provider,
      input: { ...input, ...projectScope({ projectId: requested, contextScope: input.context_scope }) },
      useContext: input.use_shared_context !== false, saveAs: "desktop-" + type });
    return runTask(task, { provider: task.preferred_provider, type: type });
  }
  if (body.taskType === "surface-spec") return runSurface(body);
  if (body.taskType === "chat") return runChat(body);
  if (body.taskType === "learning-lab") return runLearning(body);
  return runSnippet(body);
}

export async function routeBridgeRequest(request) {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  const pathname = url.pathname;
  const scope = projectId(url.searchParams.get("projectId"));
  const method = request.method || "GET";

  if (method === "GET" && pathname === "/api/ready") {
    return { ok: true, service: "microforge-bridge", projectRoot: PROJECT_ROOT, pid: process.pid, host: "127.0.0.1" };
  }
  if (method === "GET" && pathname === "/api/health") return hardeningHealth();
  if (method === "GET" && pathname === "/api/application-layer/health") return applicationLayerHealth();
  if (method === "GET" && pathname === "/api/application-layer/drift") return runWorkerRegistrySync({ apply: false });
  if (method === "GET" && pathname === "/api/social/health") return socialContentHealth();
  if (method === "GET" && pathname === "/api/social/ledger") {
    const state = await loadSocialContentState();
    return { ok: true, ledger: state.ledger };
  }
  if (method === "GET" && pathname === "/api/providers") {
    if (process.env.MICROFORGE_MODEL_FREE !== "1") await loadLocalProviderEnv();
    return { ok: true, providers: await detectAllProviders() };
  }
  if (method === "GET" && pathname === "/api/processes") return listMicroForgeProcesses();
  if (method === "GET" && pathname === "/api/safety/cloud") return cloudSafetyStatus();
  if (method === "GET" && pathname === "/api/safety/secrets") return scanGeneratedFilesForSecrets();
  if (method === "GET" && pathname === "/api/site") return { ok: true, url: MICROFORGE_SITE_URL };
  if (method === "POST" && pathname === "/api/site/open") return openMicroForgeSite();

  if (method === "GET" && pathname === "/api/terminal/token") {
    const host = request.headers.host || "127.0.0.1";
    const terminalKey = getTerminalBridgeToken();
    return {
      ok: true,
      terminalKey,
      wsUrl: `ws://${host}/api/terminal/ws?k=${encodeURIComponent(terminalKey)}`
    };
  }
  if (method === "GET" && pathname === "/api/terminal/status") {
    return {
      ok: true,
      maxSessions: TERMINAL_SESSION_LIMIT,
      sessions: terminalSessionManager.listSessions()
    };
  }
  if (method === "GET" && pathname === "/api/terminal/sessions") {
    return { ok: true, sessions: terminalSessionManager.listSessions() };
  }
  if (method === "POST" && pathname === "/api/terminal/cleanup") {
    return terminalSessionManager.cleanupAll("bridge_terminal_cleanup");
  }

  if (method === "GET" && pathname === "/api/context/recent") {
    return { ok: true, cards: await recentContextCards(Number(url.searchParams.get("limit") || 10), scope) };
  }
  if (method === "GET" && pathname === "/api/context/search") {
    const query = url.searchParams.get("q") || "";
    return { ok: true, query, cards: query ? await searchContextCards(query, { projectId: scope, topK: Number(url.searchParams.get("limit") || 5) }) : [] };
  }
  if (method === "GET" && pathname === "/api/context/card") {
    const card = await getContextCard(url.searchParams.get("id") || "");
    if (!card || card.safe_for_context === false || (card.project_id || "local-micro-worker-router") !== scope) {
      return { ok: false, card: null, status: "unavailable" };
    }
    return { ok: true, card };
  }
  if (method === "GET" && pathname === "/api/context/health") return contextCacheHealth();
  if (method === "POST" && pathname === "/api/context/prune") {
    const body = await readJsonBody(request);
    return pruneContext({ maxCards: Number(body.maxCards || 200), dryRun: body.apply !== true });
  }
  if (method === "POST" && pathname === "/api/context/compact") {
    const body = await readJsonBody(request);
    return compactContext({ maxSummaryChars: Number(body.maxSummaryChars || 900), dryRun: body.apply !== true });
  }
  if (method === "POST" && pathname === "/api/context/rebuild") return rebuildContextCache();

  if (method === "GET" && pathname === "/api/surface/latest") return surfaceLatest();
  if (method === "GET" && pathname === "/api/surface/preview") return surfacePreview(await surfaceInput(url.searchParams.get("path")));
  if (method === "GET" && pathname === "/api/surface/compare") {
    return surfaceCompare(await surfaceInput(url.searchParams.get("left")), await surfaceInput(url.searchParams.get("right")));
  }
  if (method === "POST" && pathname === "/api/surface/export") {
    const body = await readJsonBody(request);
    return surfaceExport(await surfaceInput(body.path || body.outputPath));
  }

  if (method === "POST" && pathname === "/api/task/run") return runGenericTask(await readJsonBody(request));
  if (method === "POST" && pathname === "/api/chat/run") return runChat(await readJsonBody(request));
  if (method === "POST" && pathname === "/api/learning/run") return runLearning(await readJsonBody(request));
  if (method === "POST" && pathname === "/api/snippet/run") return runSnippet(await readJsonBody(request));
  if (method === "POST" && pathname === "/api/surface/run") return runSurface(await readJsonBody(request));
  if (method === "POST" && pathname === "/api/social/generate") {
    const body = await readJsonBody(request);
    return generateNextSocialPost({
      provider: body.provider || undefined,
      dryRun: body.dryRun === true
    });
  }
  if (method === "POST" && pathname === "/api/helpers/stop") {
    const body = await readJsonBody(request);
    return stopMicroForgeHelperProcesses({includeTui:false});
  }

  if (method === "GET" && pathname === "/api/receipts/list") {
    return { ok: true, receipts: await listReceiptFiles(Number(url.searchParams.get("limit") || 50)) };
  }
  if (method === "GET" && pathname === "/api/receipts/latest") return receiptLatest();
  if (method === "GET" && pathname === "/api/artifact") return readSafeArtifact(url.searchParams.get("path"));

  const error = new Error(`No bridge route for ${method} ${pathname}`);
  error.statusCode = 404;
  throw error;
}

export function bridgeRouteManifest() {
  return {
    ok: true,
    projectRoot: PROJECT_ROOT,
    endpoints: [
      "GET /api/ready",
      "GET /api/health",
      "GET /api/application-layer/health",
      "GET /api/application-layer/drift",
      "GET /api/social/health",
      "GET /api/social/ledger",
      "GET /api/providers",
      "GET /api/processes",
      "GET /api/site",
      "POST /api/site/open",
      "GET /api/terminal/token",
      "GET /api/terminal/status",
      "GET /api/terminal/sessions",
      "POST /api/terminal/cleanup",
      "WS /api/terminal/ws",
      "GET /api/context/recent",
      "GET /api/context/search?q=",
      "GET /api/context/card?id=",
      "GET /api/surface/latest",
      "GET /api/surface/preview",
      "GET /api/surface/compare",
      "POST /api/surface/export",
      "POST /api/social/generate",
      "POST /api/task/run",
      "POST /api/chat/run",
      "POST /api/learning/run",
      "POST /api/snippet/run",
      "POST /api/helpers/stop",
      "GET /api/receipts/latest",
      "GET /api/receipts/list",
      "GET /api/artifact?path="
    ]
  };
}

export function sendJson(response, statusCode, value, origin = null) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'"
  });
  response.end(`${safeJson(value)}\n`);
}
