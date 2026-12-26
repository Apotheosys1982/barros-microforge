import { execFile, spawn } from "node:child_process";

export const PROVIDERS = ["apfel", "factforge_qwen_v3_8k", "gemma4_surface", "ornith", "deepseek", "qwen_small", "openrouter", "nvidia_nim", "omniroute", "ninerouter", "mock"];

export const PROVIDER_TIERS = {
  apfel: 0,
  factforge_qwen_v3_8k: 1,
  gemma4_surface: 1,
  ornith: 1,
  deepseek: 1,
  qwen_small: 1,
  openrouter: 2,
  nvidia_nim: 3,
  omniroute: 4,
  ninerouter: 4,
  mock: 9
};

export const SECRET_ENV_NAMES = [
  "APFEL_API_KEY",
  "OPENROUTER_API_KEY",
  "NVIDIA_NIM_API_KEY",
  "NIM_API_KEY",
  "OMNIROUTE_API_KEY",
  "NINEROUTER_API_KEY"
];

export function normalizeProviderName(name) {
  if (!name || name === "auto") return "auto";
  const normalized = String(name).trim().toLowerCase().replaceAll("-", "_");
  if (normalized === "qwen_small" || normalized === "qwen") return "qwen_small";
  if (
    normalized === "factforge_qwen_v3_8k" ||
    normalized === "factforge_qwen_8k" ||
    normalized === "factforge_8k" ||
    normalized === "factforgeqwen8k"
  ) {
    return "factforge_qwen_v3_8k";
  }
  if (
    normalized === "factforge" ||
    normalized === "factforge_qwen" ||
    normalized === "factforge_qwen_v3" ||
    normalized === "factforgeqwen" ||
    normalized === "quinn"
  ) {
    return "factforge_qwen_v3_8k";
  }
  if (
    normalized === "gemma" ||
    normalized === "gemma4" ||
    normalized === "gemma4_surface" ||
    normalized === "gemma4_surface_briefing" ||
    normalized === "gemma4surface" ||
    normalized === "gemma4briefing"
  ) {
    return "gemma4_surface";
  }
  if (normalized === "nvidia" || normalized === "nim" || normalized === "nvidia-nim") {
    return "nvidia_nim";
  }
  if (normalized === "omni" || normalized === "omniroute" || normalized === "omni_route") {
    return "omniroute";
  }
  if (normalized === "9router" || normalized === "nine_router" || normalized === "ninerouter") {
    return "ninerouter";
  }
  return normalized;
}

export function hasSecret(name) {
  return Boolean(process.env[name]);
}

export function sanitizeText(value) {
  let text = String(value ?? "");
  for (const envName of SECRET_ENV_NAMES) {
    const secret = process.env[envName];
    if (secret) text = text.split(secret).join("[REDACTED]");
  }
  text = text.replace(/sk-[A-Za-z0-9_-]{12,}/g, "sk-[REDACTED]");
  text = text.replace(/nvapi-[A-Za-z0-9_-]{12,}/g, "nvapi-[REDACTED]");
  text = text.replace(/(api[_-]?key["'=:\s]+)[A-Za-z0-9._-]{12,}/gi, "$1[REDACTED]");
  return text;
}

export function summarizeError(error) {
  if (!error) return null;
  if (typeof error === "string") return sanitizeText(error);
  return sanitizeText(error.message || error.stderr || error.stdout || String(error));
}

export async function commandExists(commandName) {
  return new Promise((resolve) => {
    execFile("/bin/zsh", ["-fc", `command -v ${shellQuote(commandName)}`], { timeout: 2000 }, (error, stdout) => {
      if (error) {
        resolve(null);
        return;
      }
      const path = String(stdout || "").trim().split("\n")[0] || null;
      resolve(path);
    });
  });
}

export async function findFirstCommand(commandNames) {
  const checked = [];
  for (const commandName of commandNames) {
    const path = await commandExists(commandName);
    checked.push({ command: commandName, found: Boolean(path), path });
    if (path) return { command: commandName, path, checked };
  }
  return { command: null, path: null, checked };
}

export function shellQuote(value) {
  return `'${String(value).replaceAll("'", "'\\''")}'`;
}

export function splitArgs(value) {
  if (!value) return [];
  return String(value).trim().split(/\s+/).filter(Boolean);
}

export async function runCliWithPrompt({ command, args = [], prompt, timeoutMs = 20000 }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGTERM");
        resolve({
          ok: false,
          output: stdout,
          error: `CLI timed out after ${timeoutMs}ms${stderr ? `: ${stderr}` : ""}`
        });
      }
    }, timeoutMs);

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
      resolve({ ok: false, output: stdout, error: summarizeError(error) });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: code === 0,
        output: stdout.trim(),
        error: code === 0 ? null : sanitizeText(stderr || `CLI exited with code ${code}`)
      });
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

export function joinUrl(baseUrl, suffix) {
  return `${String(baseUrl).replace(/\/+$/, "")}/${String(suffix).replace(/^\/+/, "")}`;
}

export async function fetchJson(url, options = {}, timeoutMs = 2500) {
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text.slice(0, 1000) };
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      text: sanitizeText(text)
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      data: null,
      failure: signal.aborted ? (controller.signal.aborted ? "timeout" : "cancelled") : "transport",
      error: signal.aborted ? "Provider request interrupted" : summarizeError(error)
    };
  } finally {
    clearTimeout(timer);
  }
}

export function extractOpenAIModels(data) {
  if (!data) return [];
  if (Array.isArray(data.data)) {
    return data.data
      .map((item) => (typeof item === "string" ? item : item?.id || item?.name))
      .filter(Boolean);
  }
  if (Array.isArray(data.models)) {
    return data.models
      .map((item) => (typeof item === "string" ? item : item?.id || item?.name))
      .filter(Boolean);
  }
  return [];
}

export async function probeOpenAICompatible({ baseUrl, apiKey = "", timeoutMs = 2500 }) {
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const result = await fetchJson(joinUrl(baseUrl, "/models"), { headers }, timeoutMs);
  const models = extractOpenAIModels(result.data);
  return {
    active: Boolean(result.ok),
    baseUrl,
    models,
    modelCount: models.length,
    status: result.status,
    error: result.ok ? null : result.error || `HTTP ${result.status}`
  };
}

export async function openAIChatCompletion({
  baseUrl,
  apiKey = "",
  model,
  messages,
  timeoutMs = 45000,
  extraHeaders = {},
  responseFormat = null,
  maxTokens = 1200
}) {
  const headers = {
    "Content-Type": "application/json",
    ...extraHeaders
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body = {
    model,
    messages,
    temperature: 0,
    max_tokens: maxTokens,
    // Gateway providers default to SSE; MicroForge's task contract expects one JSON response.
    stream: false
  };
  if (responseFormat) body.response_format = responseFormat;
  const result = await fetchJson(
    joinUrl(baseUrl, "/chat/completions"),
    {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    },
    timeoutMs
  );
  if (!result.ok) {
    return {
      ok: false,
      output: "",
      model,
      endpoint: baseUrl,
      error: result.error || result.text || `HTTP ${result.status}`
    };
  }
  const output =
    result.data?.choices?.[0]?.message?.content ??
    result.data?.choices?.[0]?.text ??
    result.data?.output_text ??
    "";
  return {
    ok: Boolean(output),
    output: String(output).trim(),
    model,
    endpoint: baseUrl,
    error: output ? null : "Provider returned no output"
  };
}
