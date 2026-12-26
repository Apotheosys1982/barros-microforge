const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "with"
]);

export function tokenize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function cardSearchText(card) {
  return [
    card.card_id,
    card.mode,
    card.task_type,
    card.provider,
    card.title,
    card.summary,
    card.language,
    card.surface_type,
    ...(Array.isArray(card.tags) ? card.tags : [])
  ].filter(Boolean).join(" ");
}

function requestedModesForQuery(query) {
  const text = String(query || "").toLowerCase();
  const modes = [];
  if (/\blearning[\s_-]*lab\b/.test(text)) modes.push("learning-lab");
  if (/\bsurface[\s_-]*spec\b/.test(text)) modes.push("surface-spec");
  if (/\bsnippet[\s_-]*forge\b|\bsnippet\b|\bcode example\b/.test(text)) modes.push("snippet-forge");
  if (/\bchat\b/.test(text)) modes.push("chat");
  return modes;
}

export function scoreCardByKeywords(card, query, options = {}) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length) return 0;
  const cardTokens = tokenize(cardSearchText(card));
  const tokenCounts = new Map();
  for (const token of cardTokens) {
    tokenCounts.set(token, (tokenCounts.get(token) || 0) + 1);
  }

  let score = 0;
  for (const token of queryTokens) {
    if (tokenCounts.has(token)) score += 6 + Math.min(tokenCounts.get(token), 3);
    for (const cardToken of tokenCounts.keys()) {
      if (cardToken !== token && (cardToken.includes(token) || token.includes(cardToken))) {
        score += 2;
      }
    }
  }

  const tags = new Set(Array.isArray(card.tags) ? card.tags.map((tag) => String(tag).toLowerCase()) : []);
  for (const token of queryTokens) {
    if (tags.has(token)) score += 5;
  }
  if (options.mode && card.mode === options.mode) score += 4;
  if (options.sessionId && card.session_id === options.sessionId) score += 4;
  if (options.projectId && card.project_id === options.projectId) score += 2;

  const requestedModes = requestedModesForQuery(query);
  if (requestedModes.includes(card.mode)) score += 30;
  if (requestedModes.length && !requestedModes.includes("chat") && card.mode === "chat") {
    score -= 14;
  }

  const timestamp = Date.parse(card.timestamp || "");
  if (Number.isFinite(timestamp)) {
    const ageHours = Math.max(0, (Date.now() - timestamp) / 36e5);
    score += Math.max(0, 5 - Math.min(5, ageHours / 24));
  }

  return score;
}

export function keywordSearchCards(cards, query, options = {}) {
  return cards
    .map((card) => ({ card, score: scoreCardByKeywords(card, query, options) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || String(b.card.timestamp || "").localeCompare(String(a.card.timestamp || "")))
    .map((item) => ({ ...item.card, retrieval_score: Number(item.score.toFixed(3)), retrieval_method: "keyword" }));
}
