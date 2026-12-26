import {
  findFirstCommand,
  openAIChatCompletion,
  probeOpenAICompatible,
  runCliWithPrompt,
  splitArgs,
  summarizeError
} from "./types.js";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const COMMAND_NAMES = ["apfel", "appfoile", "appfoil"];
const DEFAULT_BASE_URL = "http://localhost:11434/v1";
const FALLBACK_BASE_URL = "http://localhost:11435/v1";
const DEFAULT_MODEL = "apple-foundationmodel";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const PROFILE_PATH = path.join(PROJECT_ROOT, "models", "apfel-foundation", "apfel.profile.json");
const SYSTEM_FILE_PATH = path.join(PROJECT_ROOT, "models", "apfel-foundation", "apfel.system.v1.txt");
const CONTEXT_WINDOW_FALLBACK = 4096;
const DEFAULT_CHAT_MAX_OUTPUT_TOKENS = 512;
const DEFAULT_ARTIFACT_MAX_OUTPUT_TOKENS = 384;
const DEFAULT_SURFACE_SPEC_MAX_OUTPUT_TOKENS = 768;

function execFileCapture(command, args, options = {}) {
  return new Promise((resolve) => {
    execFile(command, args, {
      timeout: options.timeoutMs || 10000,
      maxBuffer: 1024 * 1024 * 4
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        stdout: String(stdout || ""),
        stderr: String(stderr || ""),
        error: error ? summarizeError(error) : null
      });
    });
  });
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function isApfelEndpoint(endpoint) {
  return Boolean(endpoint?.active && endpoint.models?.includes(DEFAULT_MODEL));
}

function stripMarkdownFences(text) {
  const trimmed = String(text || "").trim();
  const match = trimmed.match(/^```(?:json|php|css|javascript|js)?\s*\n?([\s\S]*?)\n?```$/i);
  return match ? match[1].trim() : trimmed;
}

function unwrapApfelJsonOutput(text) {
  const trimmed = String(text || "").trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed.content === "string") return parsed.content;
  } catch {
    // Plain CLI output is expected for normal runs.
  }
  return trimmed;
}

function stripApfelWorkerHeader(text) {
  return String(text || "")
    .replace(/^\s*@@ApfelFoundationWorkerV1[\s\S]*?@@EndApfelFoundationWorkerV1\s*/i, "")
    .trim();
}

function cleanApfelOutput(text) {
  return stripApfelWorkerHeader(stripMarkdownFences(unwrapApfelJsonOutput(text)));
}

async function readJsonIfPresent(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function readTextIfPresent(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function loadApfelProfile() {
  return readJsonIfPresent(PROFILE_PATH, {
    provider: "apfel",
    model: DEFAULT_MODEL,
    role: "AppleNativeLocalConversationAndMicroArtifactWorker",
    context_window_target: CONTEXT_WINDOW_FALLBACK,
    system_file: "models/apfel-foundation/apfel.system.v1.txt",
    default_chat_max_output_tokens: DEFAULT_CHAT_MAX_OUTPUT_TOKENS,
    default_artifact_max_output_tokens: DEFAULT_ARTIFACT_MAX_OUTPUT_TOKENS,
    surface_spec_fragment_max_output_tokens: DEFAULT_SURFACE_SPEC_MAX_OUTPUT_TOKENS,
    max_context_cards_default: 1,
    max_context_cards_chat: 2,
    context_card_policy: "compressed_digest_only",
    conversation_affordance: true
  });
}

function maxTokensForTask(taskType, profile) {
  if (process.env.APFEL_MAX_TOKENS) return Number(process.env.APFEL_MAX_TOKENS);
  if (taskType === "chat") return Number(profile.default_chat_max_output_tokens || DEFAULT_CHAT_MAX_OUTPUT_TOKENS);
  if (taskType === "surface-spec") return Number(profile.surface_spec_fragment_max_output_tokens || DEFAULT_SURFACE_SPEC_MAX_OUTPUT_TOKENS);
  return Number(profile.default_artifact_max_output_tokens || DEFAULT_ARTIFACT_MAX_OUTPUT_TOKENS);
}

function estimateTokens(text) {
  return Math.ceil(String(text || "").length / 4);
}

function compressPromptForBudget(text, budget) {
  const source = String(text || "");
  const targetChars = Math.max(1200, Math.floor(Math.max(256, budget) * 3.45));
  if (source.length <= targetChars) return { text: source, compressed: false };
  const head = Math.floor(targetChars * 0.34);
  const tail = Math.max(900, targetChars - head - 420);
  return {
    compressed: true,
    text: [
      source.slice(0, head).trimEnd(),
      "",
      "[Apfel prompt budget preflight compressed omitted middle context. Use only the visible prompt and say when context is missing.]",
      "",
      source.slice(-tail).trimStart()
    ].join("\n")
  };
}

async function countApfelTokens(commandPath, { systemFilePath, promptText, outputReserve }) {
  if (!commandPath) {
    const promptTokens = estimateTokens(promptText);
    const systemTokens = estimateTokens(await readTextIfPresent(systemFilePath));
    return {
      ok: true,
      source: "local_estimate",
      approximate: true,
      context_size: CONTEXT_WINDOW_FALLBACK,
      output_reserve: outputReserve,
      prompt_tokens: promptTokens,
      system_tokens: systemTokens,
      total: promptTokens + systemTokens,
      budget: CONTEXT_WINDOW_FALLBACK - outputReserve,
      fits: promptTokens + systemTokens <= CONTEXT_WINDOW_FALLBACK - outputReserve
    };
  }
  const args = [
    "--system-file",
    systemFilePath,
    "--context-output-reserve",
    String(outputReserve),
    "--count-tokens",
    "-o",
    "json",
    promptText
  ];
  const result = await execFileCapture(commandPath, args, { timeoutMs: Number(process.env.APFEL_COUNT_TOKENS_TIMEOUT_MS || 15000) });
  if (!result.ok) {
    const promptTokens = estimateTokens(promptText);
    const systemTokens = estimateTokens(await readTextIfPresent(systemFilePath));
    return {
      ok: true,
      source: "local_estimate_after_count_failure",
      approximate: true,
      countError: result.error || result.stderr,
      context_size: CONTEXT_WINDOW_FALLBACK,
      output_reserve: outputReserve,
      prompt_tokens: promptTokens,
      system_tokens: systemTokens,
      total: promptTokens + systemTokens,
      budget: CONTEXT_WINDOW_FALLBACK - outputReserve,
      fits: promptTokens + systemTokens <= CONTEXT_WINDOW_FALLBACK - outputReserve
    };
  }
  try {
    const parsed = JSON.parse(result.stdout);
    return {
      ok: true,
      source: "apfel_count_tokens",
      ...parsed,
      output_reserve: parsed.output_reserve ?? outputReserve
    };
  } catch {
    return {
      ok: false,
      source: "apfel_count_tokens",
      error: "Could not parse apfel --count-tokens JSON.",
      raw: result.stdout
    };
  }
}

async function prepareApfelPrompt(status, prompt, profile) {
  const outputReserve = maxTokensForTask(prompt.taskType, profile);
  const systemFilePath = path.resolve(PROJECT_ROOT, profile.system_file || SYSTEM_FILE_PATH);
  const initialText = String(prompt.flat || "");
  const initialBudget = await countApfelTokens(status?.commandPath, {
    systemFilePath,
    promptText: initialText,
    outputReserve
  });
  const contextSize = Number(initialBudget.context_size || profile.context_window_target || CONTEXT_WINDOW_FALLBACK);
  const inputBudget = Number(initialBudget.budget || (contextSize - outputReserve));
  const initialTotal = Number(initialBudget.total || (Number(initialBudget.prompt_tokens || 0) + Number(initialBudget.system_tokens || 0)));
  if (initialBudget.fits !== false && initialTotal <= inputBudget) {
    return {
      promptText: initialText,
      outputReserve,
      systemFilePath,
      budget: {
        ...initialBudget,
        context_window_target: contextSize,
        output_reserve: outputReserve,
        compressed: false
      }
    };
  }
  const compressed = compressPromptForBudget(initialText, inputBudget);
  const finalBudget = await countApfelTokens(status?.commandPath, {
    systemFilePath,
    promptText: compressed.text,
    outputReserve
  });
  return {
    promptText: compressed.text,
    outputReserve,
    systemFilePath,
    budget: {
      ...finalBudget,
      context_window_target: contextSize,
      output_reserve: outputReserve,
      compressed: compressed.compressed,
      initial_total: initialTotal,
      initial_budget: inputBudget
    }
  };
}

function withApfelSystemMessage(messages, systemText) {
  const durable = String(systemText || "").trim();
  if (!durable) return messages;
  return [
    { role: "system", content: durable },
    ...messages
  ];
}

async function detectCliCapabilities(commandPath) {
  if (!commandPath) {
    return {
      systemFile: false,
      schema: false,
      messages: false,
      tokenCounting: false,
      serverMode: false,
      modelInfo: false
    };
  }
  const [help, modelInfo] = await Promise.all([
    execFileCapture(commandPath, ["--help"], { timeoutMs: 5000 }),
    execFileCapture(commandPath, ["--model-info"], { timeoutMs: 10000 })
  ]);
  const text = `${help.stdout}\n${help.stderr}`;
  return {
    systemFile: text.includes("--system-file"),
    schema: text.includes("--schema"),
    messages: text.includes("--messages"),
    tokenCounting: text.includes("--count-tokens"),
    serverMode: text.includes("--serve"),
    maxTokens: text.includes("--max-tokens"),
    temperature: text.includes("--temperature"),
    contextStrategy: text.includes("--context-strategy"),
    modelInfo: modelInfo.ok,
    modelInfoText: modelInfo.stdout || modelInfo.stderr
  };
}

async function makeJsonSchemaFile(prompt) {
  if (prompt.outputFormat !== "json") return null;
  if (prompt.taskType === "surface-spec") {
    const schemaText = await fs.readFile(path.join(PROJECT_ROOT, "schemas", "surface-spec.v0.1.schema.json"), "utf8");
    const schemaPath = path.join(os.tmpdir(), `apfel-router-surface-spec-schema-${process.pid}-${Date.now()}.json`);
    await fs.writeFile(schemaPath, schemaText, "utf8");
    return schemaPath;
  }
  const requiredKeys = Array.isArray(prompt.requiredKeys) ? prompt.requiredKeys : [];
  const properties = {};
  for (const key of requiredKeys) {
    properties[key] = key === "tags"
      ? { type: "array", items: { type: "string" } }
      : { type: "string" };
  }
  const schema = {
    type: "object",
    ...(requiredKeys.length ? { required: requiredKeys, properties } : {})
  };
  const schemaPath = path.join(os.tmpdir(), `apfel-router-schema-${process.pid}-${Date.now()}.json`);
  await fs.writeFile(schemaPath, `${JSON.stringify(schema, null, 2)}\n`, "utf8");
  return schemaPath;
}

export async function detectApfel() {
  const command = await findFirstCommand(COMMAND_NAMES);
  const [profile, capabilities] = await Promise.all([
    loadApfelProfile(),
    detectCliCapabilities(command.path)
  ]);
  const candidateUrls = unique([
    process.env.APFEL_BASE_URL,
    DEFAULT_BASE_URL,
    FALLBACK_BASE_URL
  ]);
  const endpointChecks = [];
  for (const baseUrl of candidateUrls) {
    const check = await probeOpenAICompatible({ baseUrl, timeoutMs: 1800 });
    endpointChecks.push({
      ...check,
      apfelVerified: isApfelEndpoint(check),
      error: check.active && !isApfelEndpoint(check)
        ? "Endpoint responded but did not advertise apple-foundationmodel; not treating it as Apfel."
        : check.error
    });
  }
  const endpoint = endpointChecks.find((check) => check.apfelVerified) || endpointChecks[0] || null;
  const model = process.env.APFEL_DEFAULT_MODEL || DEFAULT_MODEL;
  const cliArgs = splitArgs(process.env.APFEL_CLI_ARGS);
  const liveEnabled = process.env.APFEL_ENABLE_LIVE !== "false";
  const endpointReady = liveEnabled && isApfelEndpoint(endpoint);
  const cliReady = liveEnabled && Boolean(command.path);
  const mode = endpointReady ? "server" : cliReady ? "cli" : "unavailable";

  return {
    provider: "apfel",
    tier: 0,
    role: "Apple native local conversation and micro-artifact worker",
    installed: Boolean(command.path || endpointChecks.some((check) => check.apfelVerified)),
    available: Boolean(endpointReady || cliReady),
    canRun: Boolean(endpointReady || cliReady),
    mode,
    command: command.command,
    commandPath: command.path,
    commandChecks: command.checked,
    endpointChecks,
    endpoint,
    model,
    profile,
    profilePath: PROFILE_PATH,
    systemFilePath: path.resolve(PROJECT_ROOT, profile.system_file || SYSTEM_FILE_PATH),
    contextWindowTarget: Number(profile.context_window_target || CONTEXT_WINDOW_FALLBACK),
    conversationAffordance: Boolean(profile.conversation_affordance),
    capabilities,
    defaultBaseUrl: DEFAULT_BASE_URL,
    fallbackBaseUrl: FALLBACK_BASE_URL,
    liveEnabled,
    cliArgsConfigured: cliArgs.length > 0,
    notes: endpointReady
      ? ["Verified Apfel OpenAI-compatible server advertises apple-foundationmodel.", "Apfel is treated as Apple on-device FoundationModels, not as an Ollama model."]
      : cliReady
        ? [
            "Apfel CLI command found and live use is enabled.",
            "Apfel system file/profile/prompt budget controls are available through MicroForge.",
            endpoint?.active && !endpoint.apfelVerified
              ? "Default server URL is occupied by a non-Apfel OpenAI-compatible service; falling back to CLI."
              : "No verified Apfel server found; falling back to CLI."
          ]
        : command.path
          ? ["Apfel CLI command found, but APFEL_ENABLE_LIVE=false."]
          : ["No Apfel command or verified Apfel endpoint found."]
  };
}

export async function runApfel(status, prompt) {
  try {
    const profile = status?.profile || await loadApfelProfile();
    const prepared = await prepareApfelPrompt(status, prompt, profile);
    if (!status?.liveEnabled) {
      return { ok: false, provider: "apfel", output: "", error: "APFEL_ENABLE_LIVE=false; Apfel live execution disabled by resource policy." };
    }

    if (isApfelEndpoint(status?.endpoint)) {
      if (!status.model) {
        return { ok: false, provider: "apfel", output: "", error: "Apfel endpoint active but no model was detected or configured." };
      }
      const systemText = await readTextIfPresent(prepared.systemFilePath);
      const result = await openAIChatCompletion({
        baseUrl: status.endpoint.baseUrl,
        apiKey: process.env.APFEL_API_KEY || "unused",
        model: status.model,
        messages: withApfelSystemMessage(prompt.messages, systemText),
        timeoutMs: Number(process.env.APFEL_TIMEOUT_MS || 30000),
        responseFormat: prompt.outputFormat === "json" ? { type: "json_object" } : null,
        maxTokens: prepared.outputReserve
      });
      return {
        provider: "apfel",
        ...result,
        rawOutput: result.output,
        output: cleanApfelOutput(result.output),
        apfelBudget: prepared.budget,
        profilePath: PROFILE_PATH,
        systemFilePath: prepared.systemFilePath
      };
    }

    if (status?.commandPath) {
      const schemaPath = await makeJsonSchemaFile(prompt);
      const baseArgs = [
        "--system-file",
        prepared.systemFilePath,
        "--temperature",
        "0",
        "--max-tokens",
        String(prepared.outputReserve)
      ];
      if (schemaPath) baseArgs.push("--schema", schemaPath);
      const cliResult = await runCliWithPrompt({
        command: status.commandPath,
        args: [...baseArgs, ...splitArgs(process.env.APFEL_CLI_ARGS)],
        prompt: prepared.promptText,
        timeoutMs: Number(process.env.APFEL_TIMEOUT_MS || 30000)
      });
      if (schemaPath) {
        await fs.rm(schemaPath, { force: true });
      }
      const cleaned = cleanApfelOutput(cliResult.output);
      return {
        provider: "apfel",
        ok: cliResult.ok && Boolean(cleaned),
        output: cleaned,
        rawOutput: cliResult.output,
        model: status.command || "apfel-cli",
        endpoint: status.commandPath,
        apfelBudget: prepared.budget,
        profilePath: PROFILE_PATH,
        systemFilePath: prepared.systemFilePath,
        error: cliResult.error || (cleaned ? null : "Apfel returned empty output after cleanup.")
      };
    }

    return { ok: false, provider: "apfel", output: "", error: "Apfel is not available." };
  } catch (error) {
    return { ok: false, provider: "apfel", output: "", error: summarizeError(error) };
  }
}
