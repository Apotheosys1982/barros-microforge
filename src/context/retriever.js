import { recentContextCards, searchContextCards } from "./contextCache.js";

export const DEFAULT_TOP_K = 5;

function scopeMatches(card, scope, task = {}) {
  if (scope === "all") return true;
  if (scope === "session") {
    return Boolean(task.input?.session_id && card.session_id === task.input.session_id && scopeMatches(card, "project", task));
  }
  return (card.project_id || "local-micro-worker-router") === (task.input?.project_id || "local-micro-worker-router");
}

function modeAllowed(card, allowedModes = null) {
  if (!allowedModes || !allowedModes.length) return true;
  return allowedModes.includes(card.mode);
}

export function queryForTask(task) {
  const input = task.input || {};
  return [
    input.message,
    input.instruction,
    input.natural_language_request,
    input.topic,
    input.concept,
    input.context,
    task.task_type === "chat" ? null : task.task_type
  ].filter(Boolean).join(" ");
}

export async function retrieveContextCardsForTask(task, options = {}) {
  const topK = Number(options.topK || task.input?.context_top_k || DEFAULT_TOP_K);
  const scope = options.scope || task.input?.context_scope || "project";
  const query = options.query || queryForTask(task);
  const allowedModes = options.allowedModes || task.input?.context_modes || null;
  const searched = query.trim()
    ? await searchContextCards(query, {
        topK: Math.max(topK * 3, topK),
        mode: task.task_type === "chat" ? null : task.task_type,
        sessionId: task.input?.session_id || null,
        projectId: scope === "all" ? null : (task.input?.project_id || "local-micro-worker-router")
      })
    : await recentContextCards(Math.max(topK * 3, topK), scope === "all" ? null : (task.input?.project_id || "local-micro-worker-router"));

  return searched
    .filter((card) => card.safe_for_context !== false)
    .filter((card) => scopeMatches(card, scope, task))
    .filter((card) => modeAllowed(card, allowedModes))
    .slice(0, topK);
}
