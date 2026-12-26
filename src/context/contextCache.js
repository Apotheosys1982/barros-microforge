import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keywordSearchCards } from "./keywordIndex.js";
import { rebuildSemanticIndex, semanticIndexAvailable } from "./semanticIndex.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, "../..");
export const CONTEXT_DIR = path.join(PROJECT_ROOT, "context");
export const CACHE_PATH = path.join(CONTEXT_DIR, "cache.jsonl");
export const INDEX_PATH = path.join(CONTEXT_DIR, "index.json");
export const EMBEDDINGS_DIR = path.join(CONTEXT_DIR, "embeddings");

export async function ensureContextDirs() {
  await fs.mkdir(EMBEDDINGS_DIR, { recursive: true });
  await fs.mkdir(CONTEXT_DIR, { recursive: true });
  try {
    await fs.access(CACHE_PATH);
  } catch {
    await fs.writeFile(CACHE_PATH, "", "utf8");
  }
  try {
    await fs.access(INDEX_PATH);
  } catch {
    await writeContextIndex([]);
  }
}

function parseJsonLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

export async function readContextCards() {
  await ensureContextDirs();
  const text = await fs.readFile(CACHE_PATH, "utf8");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(parseJsonLine)
    .filter(Boolean);
}

export async function writeContextIndex(cards = null) {
  const resolvedCards = cards || await readContextCards();
  const index = {
    updated_at: new Date().toISOString(),
    cache_path: CACHE_PATH,
    card_count: resolvedCards.length,
    semantic_enabled: semanticIndexAvailable(),
    cards: resolvedCards.map((card) => ({
      card_id: card.card_id,
      timestamp: card.timestamp,
      mode: card.mode,
      task_type: card.task_type,
      title: card.title,
      tags: card.tags || [],
      artifact_path: card.artifact_path || null,
      receipt_path: card.receipt_path || null,
      validation_status: card.validation_status
    }))
  };
  await fs.writeFile(INDEX_PATH, `${JSON.stringify(index, null, 2)}\n`, "utf8");
  return index;
}

export async function appendContextCard(card) {
  await ensureContextDirs();
  await fs.appendFile(CACHE_PATH, `${JSON.stringify(card)}\n`, "utf8");
  const cards = await readContextCards();
  const index = await writeContextIndex(cards);
  return { card, cachePath: CACHE_PATH, indexPath: INDEX_PATH, index };
}

export async function recentContextCards(limit = 10, projectId = null) {
  const cards = await readContextCards();
  return cards
    .filter(card => !projectId || (card.project_id || "local-micro-worker-router") === projectId)
    .filter((card) => card.safe_for_context !== false)
    .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")))
    .slice(0, limit);
}

export async function getContextCard(cardId) {
  const cards = await readContextCards();
  return cards.find((card) => card.card_id === cardId) || null;
}

export async function searchContextCards(query, options = {}) {
  const cards = await readContextCards();
  const safeCards = cards.filter(card => card.safe_for_context !== false &&
    (!options.projectId || (card.project_id || "local-micro-worker-router") === options.projectId));
  const keywordResults = keywordSearchCards(safeCards, query, options);
  return keywordResults.slice(0, Number(options.topK || 5));
}

export async function rebuildContextCache() {
  await ensureContextDirs();
  const cards = await readContextCards();
  const index = await writeContextIndex(cards);
  const semantic = await rebuildSemanticIndex(cards);
  return {
    ok: true,
    cachePath: CACHE_PATH,
    indexPath: INDEX_PATH,
    cardCount: cards.length,
    semantic
  };
}

export async function contextCacheHealth() {
  await ensureContextDirs();
  const cards = await readContextCards();
  const safeCards = cards.filter(card => card.safe_for_context !== false);
  const missingSchemaVersion = cards.filter((card) => !card.schema_version).length;
  const skipExternalChecks = process.env.MICROFORGE_DISABLE_EXTERNAL_CONTEXT_FILE_CHECKS === "1";
  const missingArtifacts = [];
  const missingReceipts = [];
  const externalArtifactsSkipped = [];
  const externalReceiptsSkipped = [];
  for (const card of cards) {
    if (card.artifact_path) {
      if (skipExternalChecks && !isProjectPath(card.artifact_path)) {
        externalArtifactsSkipped.push({ card_id: card.card_id, artifact_path: card.artifact_path });
        continue;
      }
      try {
        await fs.access(card.artifact_path);
      } catch {
        missingArtifacts.push({ card_id: card.card_id, artifact_path: card.artifact_path });
      }
    }
    if (card.receipt_path) {
      if (skipExternalChecks && !isProjectPath(card.receipt_path)) {
        externalReceiptsSkipped.push({ card_id: card.card_id, receipt_path: card.receipt_path });
        continue;
      }
      try {
        await fs.access(card.receipt_path);
      } catch {
        missingReceipts.push({ card_id: card.card_id, receipt_path: card.receipt_path });
      }
    }
  }
  return {
    ok: missingArtifacts.length === 0 && missingReceipts.length === 0,
    cachePath: CACHE_PATH,
    indexPath: INDEX_PATH,
    cardCount: cards.length,
    safeCardCount: safeCards.length,
    unsafeCardCount: cards.length - safeCards.length,
    missingSchemaVersion,
    missingArtifacts,
    missingReceipts,
    externalArtifactsSkipped,
    externalReceiptsSkipped,
    semanticEnabled: semanticIndexAvailable(),
    embeddingsRequired: false
  };
}

function isProjectPath(filePath) {
  const resolved = path.resolve(String(filePath || ""));
  const relative = path.relative(PROJECT_ROOT, resolved);
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export async function pruneContextCache(options = {}) {
  await ensureContextDirs();
  const maxCards = Number(options.maxCards || 200);
  const dryRun = options.dryRun === true;
  const cards = await readContextCards();
  const sorted = [...cards].sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")));
  const keep = sorted.slice(0, maxCards).sort((a, b) => String(a.timestamp || "").localeCompare(String(b.timestamp || "")));
  const removed = sorted.slice(maxCards);
  if (!dryRun) {
    await fs.writeFile(CACHE_PATH, keep.map((card) => JSON.stringify(card)).join("\n") + (keep.length ? "\n" : ""), "utf8");
    await writeContextIndex(keep);
  }
  return {
    ok: true,
    dryRun,
    before: cards.length,
    after: keep.length,
    removedCount: removed.length,
    removedCardIds: removed.map((card) => card.card_id)
  };
}

export async function compactContextCache(options = {}) {
  await ensureContextDirs();
  const maxSummaryChars = Number(options.maxSummaryChars || 900);
  const dryRun = options.dryRun === true;
  const cards = await readContextCards();
  let changed = 0;
  const compacted = cards.map((card) => {
    const next = {
      schema_version: card.schema_version || "context_card.v0.1",
      ...card
    };
    if (typeof next.summary === "string" && next.summary.length > maxSummaryChars) {
      next.summary = `${next.summary.slice(0, maxSummaryChars)}...`;
      changed += 1;
    }
    return next;
  });
  if (!dryRun) {
    await fs.writeFile(CACHE_PATH, compacted.map((card) => JSON.stringify(card)).join("\n") + (compacted.length ? "\n" : ""), "utf8");
    await writeContextIndex(compacted);
  }
  return {
    ok: true,
    dryRun,
    cardCount: cards.length,
    changed
  };
}
