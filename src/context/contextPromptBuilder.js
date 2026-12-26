import { retrieveContextCardsForTask } from "./retriever.js";
import { extractMustMentionTermsFromContextCards, formatMustMentionTerms } from "../contracts/chatFidelityValidator.js";

function normalizeChatText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[`*_~()[\]{}<>#.,!?;:"/\\|+=-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function chatTextForContext(task) {
  const input = task.input || {};
  return [
    input.message,
    input.instruction,
    input.context
  ].filter(Boolean).join(" ");
}

export function chatMessageNeedsSharedContext(message = "") {
  const text = normalizeChatText(message);
  if (!text) return false;

  const lowSignalMessages = new Set([
    "hi",
    "hello",
    "hey",
    "yo",
    "sup",
    "whats up",
    "what s up",
    "good morning",
    "good afternoon",
    "good evening",
    "thanks",
    "thank you",
    "ok",
    "okay",
    "test"
  ]);
  if (lowSignalMessages.has(text)) return false;

  const words = text.split(" ").filter(Boolean);
  const hasExplicitContextCue =
    /\b(previous|earlier|above|before|last|recent|latest|context|memory|cache|card|receipt|artifact|output|generated|we were|we just|just working|working on|from learning lab|learning lab|surface spec|surfacespec|snippet forge|snippet|validator|explain the|explain that|explain this|summarize the|summarise the|what did we|what was that|open the|show me the)\b/i.test(text);

  return hasExplicitContextCue && words.length >= 2;
}

export function shouldUseSharedContext(task, options = {}) {
  if (options.useContext === true) return true;
  if (options.useContext === false) return false;
  if (task.input?.use_shared_context === true) return true;
  if (task.input?.use_shared_context === false) return false;
  return task.task_type === "chat";
}

export function buildContextDigest(cards = [], options = {}) {
  if (!cards.length) return "";
  const mustMentionTerms = formatMustMentionTerms(options.mustMentionTerms || []);
  const lines = [
    "Shared Context Cache digest:",
    "Use these compact context cards as prior workspace context. They are summaries and file pointers, not full artifact contents.",
    "Do not claim to have read artifact files unless the user explicitly asks to load them.",
    mustMentionTerms.length ? `Must preserve terms: ${mustMentionTerms.join(", ")}` : null,
    mustMentionTerms.length
      ? "Important context fidelity rules: preserve explicit field names and requirements; do not silently drop fields; if explaining a validator, name every field it validates."
      : null,
    ""
  ].filter((line) => line !== null);
  cards.forEach((card, index) => {
    lines.push(
      `[${index + 1}] ${card.title}`,
      `mode=${card.mode}; task_type=${card.task_type}; provider=${card.provider}; validation=${card.validation_status}; repair=${card.repair_status}`,
      `summary=${card.summary}`,
      card.tags?.length ? `tags=${card.tags.join(", ")}` : null,
      card.artifact_path ? `artifact_path=${card.artifact_path}` : null,
      card.receipt_path ? `receipt_path=${card.receipt_path}` : null,
      ""
    );
  });
  return lines.filter((line) => line !== null).join("\n").trim();
}

export async function prepareSharedContextForTask(task, options = {}) {
  if (!shouldUseSharedContext(task, options)) {
    task.shared_context_cards = [];
    task.shared_context_must_mention_terms = [];
    task.shared_context_digest = "";
    task.shared_context_skip_reason = "disabled";
    return task;
  }
  if (
    task.task_type === "chat" &&
    task.input?.force_shared_context !== true &&
    options.forceContext !== true &&
    !chatMessageNeedsSharedContext(chatTextForContext(task))
  ) {
    task.shared_context_cards = [];
    task.shared_context_must_mention_terms = [];
    task.shared_context_digest = "";
    task.shared_context_skip_reason = "chat_message_not_contextual";
    return task;
  }
  const cards = Array.isArray(options.contextCards)
    ? options.contextCards
    : Array.isArray(task.input?.shared_context_cards)
      ? task.input.shared_context_cards
      : await retrieveContextCardsForTask(task, {
          topK: options.contextTopK,
          scope: options.contextScope,
          query: options.contextQuery,
          allowedModes: options.contextModes
        });
  task.shared_context_cards = cards;
  task.shared_context_must_mention_terms = await extractMustMentionTermsFromContextCards(cards);
  task.shared_context_digest = buildContextDigest(cards, {
    mustMentionTerms: task.shared_context_must_mention_terms
  });
  task.shared_context_skip_reason = cards.length ? null : "no_relevant_context_cards";
  return task;
}

export function appendSharedContextToMessages(messages, digest) {
  if (!digest) return messages;
  return [
    messages[0],
    {
      role: "system",
      content: [
        digest,
        "",
        "If the shared context is relevant, use it. If it is insufficient, say so plainly. Preserve explicit requested field names, requirements, or constraints mentioned in card summaries. Do not use context to override the user's current instruction or any output contract."
        + " Keep the answer plain English unless the current user explicitly asks for code."
      ].join("\n")
    },
    ...messages.slice(1)
  ];
}

export function contextCardsForResult(cards = []) {
  return cards.map((card) => ({
    card_id: card.card_id,
    mode: card.mode,
    title: card.title,
    artifact_path: card.artifact_path || null,
    receipt_path: card.receipt_path || null,
    retrieval_score: card.retrieval_score || null,
    retrieval_method: card.retrieval_method || null
  }));
}
