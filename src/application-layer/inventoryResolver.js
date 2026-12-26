import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
export const REGISTRY_DIR = path.join(PROJECT_ROOT, "application-layer", "registry");

// Helper to format bytes to human readable sizes
function formatBytes(bytes) {
  if (!bytes || isNaN(bytes)) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

// Read JSON file safely
async function readJsonSafe(filePath) {
  try {
    const text = await fs.readFile(filePath, "utf8");
    return JSON.parse(text);
  } catch {
    return [];
  }
}

// Read and parse Modelfile parameters
async function parseModelfile(relativePath) {
  if (!relativePath) return { baseModel: null, contextTarget: null };
  const absolutePath = path.resolve(PROJECT_ROOT, relativePath);
  try {
    const content = await fs.readFile(absolutePath, "utf8");
    const fromMatch = content.match(/^FROM\s+(\S+)/m);
    const numCtxMatch = content.match(/^PARAMETER\s+num_ctx\s+(\d+)/m);
    return {
      baseModel: fromMatch ? fromMatch[1].trim() : null,
      contextTarget: numCtxMatch ? parseInt(numCtxMatch[1], 10) : null
    };
  } catch {
    return { baseModel: null, contextTarget: null };
  }
}

// Fetch live status from local Ollama service
async function queryOllamaStatus() {
  const status = { active: false, models: new Map(), activeModels: new Set() };
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const tagsResponse = await fetch("http://127.0.0.1:11434/api/tags", { signal: controller.signal });
    clearTimeout(timeoutId);
    
    if (tagsResponse.ok) {
      status.active = true;
      const tagsData = await tagsResponse.json();
      if (Array.isArray(tagsData.models)) {
        for (const m of tagsData.models) {
          status.models.set(m.name, {
            sizeOnDisk: formatBytes(m.size),
            sizeBytes: m.size
          });
        }
      }
    }
    
    const psController = new AbortController();
    const psTimeoutId = setTimeout(() => psController.abort(), 1500);
    const psResponse = await fetch("http://127.0.0.1:11434/api/ps", { signal: psController.signal });
    clearTimeout(psTimeoutId);
    
    if (psResponse.ok) {
      const psData = await psResponse.json();
      if (Array.isArray(psData.models)) {
        for (const m of psData.models) {
          status.activeModels.add(m.name);
        }
      }
    }
  } catch {
    // Ollama not running or unresponsive
  }
  return status;
}

export async function getUnifiedInventory() {
  const workers = await readJsonSafe(path.join(REGISTRY_DIR, "workers.json"));
  const ollama = await queryOllamaStatus();
  const unifiedList = [];

  for (const worker of workers) {
    if (worker.status !== "active") continue;

    const workerId = worker.id;
    const displayName = worker.displayName || workerId;
    const purpose = worker.description || "";
    const tags = worker.tags || [];
    const metadata = worker.metadata || {};
    const ollamaModel = metadata.ollamaModel || null;

    let baseModel = metadata.baseModel || null;
    let contextTarget = metadata.contextWindowTarget || null;

    // Retrieve authoritative Modelfile parameters
    let modelfilePath = null;
    if (Array.isArray(worker.authoritativePaths)) {
      const mfPathEntry = worker.authoritativePaths.find(p => p.source === "Modelfile" || p.path.includes("Modelfile"));
      if (mfPathEntry) modelfilePath = mfPathEntry.path;
    }

    if (modelfilePath) {
      const mfParsed = await parseModelfile(modelfilePath);
      if (mfParsed.baseModel) baseModel = mfParsed.baseModel;
      if (mfParsed.contextTarget) contextTarget = mfParsed.contextTarget;
    }

    let status = "not_installed";
    let sizeOnDisk = null;
    let isWarm = false;

    if (ollamaModel) {
      const installedModel = ollama.models.get(ollamaModel);
      if (installedModel) {
        status = "installed";
        sizeOnDisk = installedModel.sizeOnDisk;
        isWarm = ollama.activeModels.has(ollamaModel);
      }
    } else if (metadata.providerId === "apfel_cli") {
      // Mock local check or treat as installed for static displays
      status = "installed";
      sizeOnDisk = "N/A";
    } else if (metadata.cloud) {
      status = "installed";
      sizeOnDisk = "Cloud";
    }

    unifiedList.push({
      workerId,
      displayName,
      purpose,
      ollamaTag: ollamaModel,
      baseModel,
      sizeOnDisk,
      contextTarget,
      status,
      isWarm,
      tags
    });
  }

  return unifiedList;
}
