import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function ollamaInventoryCheck(registry) {
  if (process.env.MICROFORGE_MODEL_FREE === "1") return {ok:false, status:"disabled", available:false, models:[], checks:[]};
  let stdout = "";
  try {
    const result = await execFileAsync("ollama", ["list"], { timeout: 10000 });
    stdout = result.stdout || "";
  } catch (error) {
    return { ok: false, available: false, error: error.message, models: [], checks: [] };
  }
  const models = stdout.split(/\r?\n/).slice(1).map((line) => line.trim().split(/\s+/)[0]).filter(Boolean);
  const checks = (registry.objects.worker || [])
    .filter((worker) => worker.metadata?.ollamaModel)
    .map((worker) => ({
      workerId: worker.id,
      status: worker.status,
      model: worker.metadata.ollamaModel,
      installed: models.includes(worker.metadata.ollamaModel),
      expectedInstalled: worker.status === "active"
    }));
  return {
    ok: checks.every((check) => check.installed || registry.objectIndex.get("worker", check.workerId)?.status !== "active"),
    available: true,
    models,
    checks
  };
}
