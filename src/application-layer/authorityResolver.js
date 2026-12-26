import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./registryLoader.js";

function resolveBindingPath(binding) {
  const rawPath = typeof binding === "string" ? binding : binding?.path;
  if (!rawPath) return null;
  return path.resolve(path.isAbsolute(rawPath) ? rawPath : path.join(PROJECT_ROOT, rawPath));
}

export async function resolveAuthority(object) {
  const bindings = [];
  for (const binding of object?.authoritativePaths || []) {
    const resolvedPath = resolveBindingPath(binding);
    if (!resolvedPath) continue;
    const stat = await fs.stat(resolvedPath).catch(() => null);
    bindings.push({
      path: resolvedPath,
      relativePath: path.relative(PROJECT_ROOT, resolvedPath),
      required: typeof binding === "object" ? binding.required !== false : true,
      exists: Boolean(stat),
      type: stat?.isDirectory() ? "directory" : stat?.isFile() ? "file" : "missing",
      source: typeof binding === "object" ? binding.source || null : null
    });
  }
  return {
    objectId: object?.id || null,
    sourceOfTruth: object?.sourceOfTruth || null,
    bindings,
    ok: bindings.every((binding) => binding.exists || !binding.required)
  };
}
