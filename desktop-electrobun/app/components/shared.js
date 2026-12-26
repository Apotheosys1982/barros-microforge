export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function statusDot(ok, warn = false) {
  const cls = ok ? "ok" : warn ? "warn" : "bad";
  return `<span class="dot ${cls}"></span>`;
}

export const PROVIDER_LABELS = {
  apfel: "Apfel Foundation",
  factforge_qwen_v3_8k: "FactForge Qwen 8K",
  gemma4_surface: "Gemma 4 Surface",
  deepseek: "DeepSeek",
  qwen_small: "qwen-small",
  ornith: "ornith",
  openrouter: "OpenRouter",
  nvidia_nim: "NVIDIA NIM",
  omniroute: "OmniRoute",
  ninerouter: "9Router",
  mock: "mock"
};

const PROVIDER_ORDER = ["factforge_qwen_v3_8k", "gemma4_surface", "ornith", "deepseek", "qwen_small", "apfel", "openrouter", "nvidia_nim", "omniroute", "ninerouter", "mock"];
const CLOUD_PROVIDERS = new Set(["openrouter", "nvidia_nim"]);
const GATEWAY_PROVIDERS = new Set(["omniroute", "ninerouter"]);
const LOCAL_MODEL_PREFERRED = ["qwen2.5:1.5b"];
const OPENROUTER_FREE_PREFERRED = [
  "openai/gpt-oss-20b:free",
  "openai/gpt-oss-120b:free",
  "qwen/qwen3-coder:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "qwen/qwen3-next-80b-a3b-instruct:free",
  "google/gemma-4-31b-it:free",
  "cohere/north-mini-code:free",
  "meta-llama/llama-3.2-3b-instruct:free"
];

export function providerStatuses(state) {
  return state.providers?.providers || state.health?.providers || {};
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function composerRouteValue(provider, model = "") {
  return `${provider}:${encodeURIComponent(model || "")}`;
}

export function parseComposerRouteValue(value) {
  const text = String(value || "");
  const separator = text.indexOf(":");
  if (separator === -1) return { provider: text, model: "" };
  return {
    provider: text.slice(0, separator),
    model: decodeURIComponent(text.slice(separator + 1))
  };
}

export function isCloudProvider(provider) {
  return CLOUD_PROVIDERS.has(provider) || GATEWAY_PROVIDERS.has(provider) || provider === "mock";
}

function shortModel(provider, model) {
  const value = String(model || "").trim();
  if (!value) return "";
  if (provider === "openrouter") return value.split("/").pop();
  if (["nvidia_nim", "omniroute", "ninerouter"].includes(provider)) return value.split("/").pop();
  return value;
}

function nineRouterModelLabel(model) {
  const value = String(model || "").trim();
  if (value.startsWith("kc/")) return `9Router · Kilo Code · ${value.slice(3)}`;
  if (value.startsWith("mimo-free/")) return `9Router · MiMo Code Free · ${value.slice("mimo-free/".length)}`;
  if (value.startsWith("oc/")) return `9Router · OpenCode Free · ${value.slice(3)}`;
  return `9Router · ${value}`;
}

function providerOptionLabel(key, status) {
  const label = PROVIDER_LABELS[key] || key;
  const model = shortModel(key, status?.model);
  const suffix = model ? ` · ${model}` : CLOUD_PROVIDERS.has(key) ? " · cloud" : "";
  return `${label}${suffix}`;
}

export function renderProviderOptions(state, selected = "qwen_small", preferred = []) {
  const statuses = providerStatuses(state);
  const ordered = [...new Set([...preferred, ...PROVIDER_ORDER])];
  return ordered
    .filter((key) => key === "mock" || statuses[key] || PROVIDER_ORDER.includes(key))
    .map((key) => {
      const status = statuses[key] || {};
      const configured = Boolean(status.canRun || status.installed || key === "mock");
      const disabled = !configured || (key === "ornith" && status.canRun === false);
      const reason = key === "ornith" && status.canRun === false ? "locked" : !configured ? "not configured" : "";
      const label = `${providerOptionLabel(key, status)}${reason ? ` (${reason})` : ""}`;
      return `<option value="${escapeHtml(key)}" ${selected === key ? "selected" : ""} ${disabled ? "disabled" : ""}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

function orderedModelsForProvider(state, provider) {
  const status = providerStatuses(state)[provider] || {};
  const models = Array.isArray(status.endpoint?.models) ? status.endpoint.models : [];
  if (provider === "openrouter") {
    const freeModels = models.filter((model) => String(model).endsWith(":free"));
    const orderedFree = [
      ...OPENROUTER_FREE_PREFERRED.filter((model) => freeModels.includes(model)),
      ...freeModels.filter((model) => !OPENROUTER_FREE_PREFERRED.includes(model))
    ];
    return orderedFree.slice(0, 30);
  }
  return (models.length ? models : [status.model]).filter(Boolean).slice(0, 30);
}

function localModelRoutes(state) {
  const statuses = providerStatuses(state);
  const factforge8k = statuses.factforge_qwen_v3_8k || {};
  const factforge8kModel = factforge8k.model || "factforge-qwen:v3-8k";
  const routes = [{
    provider: "factforge_qwen_v3_8k",
    model: factforge8kModel,
    label: `FactForge Qwen 8K · ${factforge8kModel}`,
    disabled: Boolean(statuses.factforge_qwen_v3_8k && factforge8k.canRun === false)
  }];

  const gemma4 = statuses.gemma4_surface || {};
  const gemma4Model = gemma4.model || "gemma4-surface-briefing:v1";
  routes.push({
    provider: "gemma4_surface",
    model: gemma4Model,
    label: `Gemma 4 Surface · ${gemma4Model}`,
    disabled: Boolean(statuses.gemma4_surface && gemma4.canRun === false)
  });

  const ornith = statuses.ornith || {};
  const ornithModel = ornith.model || "ornith-microforge:v2";
  routes.push({
    provider: "ornith",
    model: ornithModel,
    label: `Ornith Code · ${ornithModel}`,
    disabled: Boolean(statuses.ornith && ornith.canRun === false)
  });

  const deepseek = statuses.deepseek || {};
  const deepseekModel = deepseek.model || "deepseek-microforge:v1";
  routes.push({
    provider: "deepseek",
    model: deepseekModel,
    label: `DeepSeek · ${deepseekModel}`,
    disabled: Boolean(statuses.deepseek && deepseek.canRun === false)
  });

  const qwen = statuses.qwen_small || {};
  const qwenModels = Array.isArray(qwen.endpoint?.models)
    ? qwen.endpoint.models.filter((model) => String(model).startsWith("qwen"))
    : [];
  const orderedQwenModels = unique([
    ...LOCAL_MODEL_PREFERRED,
    ...qwenModels,
    qwen.model
  ]);
  const qwenDisabled = Boolean(statuses.qwen_small && qwen.canRun === false);
  routes.push(...orderedQwenModels.map((model) => ({
    provider: "qwen_small",
    model,
    label: model,
    disabled: qwenDisabled
  })));

  const apfel = statuses.apfel || {};
  const apfelModel = apfel.model || "apple-foundationmodel";
  routes.push({
    provider: "apfel",
    model: apfelModel,
    label: `Apfel Foundation · ${apfelModel}`,
    disabled: Boolean(statuses.apfel && apfel.canRun === false)
  });

  return routes.length ? routes : [
    { provider: "factforge_qwen_v3_8k", model: "factforge-qwen:v3-8k", label: "FactForge Qwen 8K · factforge-qwen:v3-8k", disabled: false },
    { provider: "gemma4_surface", model: "gemma4-surface-briefing:v1", label: "Gemma 4 Surface · gemma4-surface-briefing:v1", disabled: false },
    { provider: "qwen_small", model: "qwen2.5:1.5b", label: "qwen2.5:1.5b", disabled: false },
    { provider: "ornith", model: "ornith-microforge:v2", label: "Ornith Code · ornith-microforge:v2", disabled: false },
    { provider: "deepseek", model: "deepseek-microforge:v1", label: "DeepSeek · deepseek-microforge:v1", disabled: false },
    { provider: "apfel", model: "apple-foundationmodel", label: "Apfel Foundation · apple-foundationmodel", disabled: false }
  ];
}

function cloudModelRoutes(state) {
  const statuses = providerStatuses(state);
  const openrouter = statuses.openrouter || {};
  const openrouterModels = orderedModelsForProvider(state, "openrouter").slice(0, 12);
  const openrouterDisabled = Boolean(statuses.openrouter && openrouter.canRun === false);
  const openrouterRoutes = openrouterModels.map((model) => ({
    provider: "openrouter",
    model,
    label: `OpenRouter · ${shortModel("openrouter", model)}`,
    disabled: openrouterDisabled
  }));

  const nim = statuses.nvidia_nim || {};
  const nimModels = orderedModelsForProvider(state, "nvidia_nim").slice(0, 8);
  const nimDisabled = Boolean(statuses.nvidia_nim && nim.canRun === false);
  const nimRoutes = nimModels.map((model) => ({
    provider: "nvidia_nim",
    model,
    label: `NVIDIA NIM · ${shortModel("nvidia_nim", model)}`,
    disabled: nimDisabled
  }));

  return [
    ...openrouterRoutes,
    ...nimRoutes,
    { provider: "mock", model: "mock-contract-fixture", label: "mock · contract fixture", disabled: false }
  ];
}

function gatewayModelRoutes(state) {
  const statuses = providerStatuses(state);
  return ["omniroute", "ninerouter"].flatMap((provider) => {
    const status = statuses[provider] || {};
    const models = orderedModelsForProvider(state, provider).slice(0, 20);
    const disabled = Boolean(statuses[provider] && status.canRun === false);
    return models.map((model) => ({
      provider,
      model,
      label: provider === "ninerouter"
        ? nineRouterModelLabel(model)
        : `${PROVIDER_LABELS[provider]} · ${shortModel(provider, model)}`,
      disabled
    }));
  });
}

export function resolveComposerRoute(state, provider = "factforge_qwen_v3_8k", model = "") {
  const normalizedProvider = provider;
  const normalizedModel = provider === "ornith" && !model ? "ornith-microforge:v2" : model;
  const routes = [...localModelRoutes(state), ...cloudModelRoutes(state), ...gatewayModelRoutes(state)];
  const exact = routes.find((route) => (
    route.provider === normalizedProvider &&
    (!normalizedModel || route.model === normalizedModel)
  ));
  if (exact) return exact;
  if (isCloudProvider(normalizedProvider)) {
    const remoteRoutes = [...cloudModelRoutes(state), ...gatewayModelRoutes(state)];
    return remoteRoutes.find((route) => route.provider === normalizedProvider) || remoteRoutes[0] || routes[0];
  }
  return localModelRoutes(state)[0] || routes[0] || { provider: "factforge_qwen_v3_8k", model: "factforge-qwen:v3-8k", label: "FactForge Qwen 8K · factforge-qwen:v3-8k" };
}

function renderRouteOption(route, selectedValue) {
  const value = composerRouteValue(route.provider, route.model);
  return `<option value="${escapeHtml(value)}" ${value === selectedValue ? "selected" : ""} ${route.disabled ? "disabled" : ""}>${escapeHtml(route.label)}</option>`;
}

export function renderComposerRouteOptions(state, selectedProvider = "qwen_small", selectedModel = "") {
  const selected = resolveComposerRoute(state, selectedProvider, selectedModel);
  const selectedValue = composerRouteValue(selected.provider, selected.model);
  const local = localModelRoutes(state).map((route) => renderRouteOption(route, selectedValue)).join("");
  const cloud = cloudModelRoutes(state).map((route) => renderRouteOption(route, selectedValue)).join("");
  const gateways = gatewayModelRoutes(state).map((route) => renderRouteOption(route, selectedValue)).join("");
  return `
    <optgroup label="Local">
      ${local}
    </optgroup>
    <optgroup label="Cloud">
      ${cloud}
    </optgroup>
    <optgroup label="Gateways · cloud transit">
      ${gateways || `<option disabled>Start OmniRoute or 9Router</option>`}
    </optgroup>
  `;
}

export function defaultModelForProvider(state, provider) {
  const status = providerStatuses(state)[provider] || {};
  const models = orderedModelsForProvider(state, provider);
  if (provider === "openrouter") {
    return models.find((model) => model === status.model) || models[0] || status.model || "";
  }
  return status.model || models[0] || "";
}

export function renderModelOptions(state, provider, selected = "") {
  const models = orderedModelsForProvider(state, provider);
  const value = selected && models.includes(selected) ? selected : defaultModelForProvider(state, provider);
  if (!models.length) {
    return `<option value="">default model</option>`;
  }
  return models.map((model) => `
    <option value="${escapeHtml(model)}" ${model === value ? "selected" : ""}>${escapeHtml(model)}</option>
  `).join("");
}

export function compactPath(value) {
  const text = String(value || "");
  if (!text) return "none";
  const parts = text.split("/");
  return parts.length > 4 ? `.../${parts.slice(-3).join("/")}` : text;
}

export function button(label, action, extra = "") {
  return `<button class="button ${extra}" data-action="${escapeHtml(action)}">${escapeHtml(label)}</button>`;
}

export function pretty(value, maxLines = 80) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? {}, null, 2);
  return escapeHtml(text.split(/\r?\n/).slice(0, maxLines).join("\n"));
}

export function fieldsFromSurface(summary) {
  return (summary?.fields || []).map((field) => `<span class="tag">${escapeHtml(field)}</span>`).join("");
}
