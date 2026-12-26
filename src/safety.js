import fs from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./router.js";

const SECRET_PATTERN = /(sk-or-v1-[A-Za-z0-9_-]+|sk_9router|sk-[A-Za-z0-9_-]{12,}|nvapi-[A-Za-z0-9_-]+)/g;
const DEFAULT_SCAN_TARGETS = [
  "context",
  "reports",
  "receipts",
  "scratch",
  "docs",
  "README.md",
  ".env.example"
];

async function collectFiles(targetPath) {
  const absolutePath = path.resolve(PROJECT_ROOT, targetPath);
  const stat = await fs.stat(absolutePath).catch(() => null);
  if (!stat) return [];
  if (stat.isFile()) return [absolutePath];
  if (!stat.isDirectory()) return [];
  const files = [];
  const entries = await fs.readdir(absolutePath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    files.push(...await collectFiles(path.relative(PROJECT_ROOT, path.join(absolutePath, entry.name))));
  }
  return files;
}

export async function scanGeneratedFilesForSecrets(targets = DEFAULT_SCAN_TARGETS) {
  const files = (await Promise.all(targets.map(collectFiles))).flat();
  const findings = [];
  for (const filePath of files) {
    let text = "";
    try {
      text = await fs.readFile(filePath, "utf8");
    } catch {
      continue;
    }
    for (const match of text.matchAll(SECRET_PATTERN)) {
      findings.push({
        filePath,
        match: `${match[1].slice(0, 8)}...[REDACTED]`
      });
    }
  }
  return {
    ok: findings.length === 0,
    scannedFiles: files.length,
    findings
  };
}

export function cloudSafetyStatus() {
  return {
    ok: true,
    detectionAllowed: true,
    completionAllowedByEnv: process.env.CLOUD_COMPLETION_ALLOW === "1",
    directExplicitProviderSelectionAllowed: true,
    autoFallbackCloudCompletionAllowed: process.env.CLOUD_COMPLETION_ALLOW === "1",
    notes: [
      "Cloud provider detection may probe model metadata without treating that as a completion.",
      "OpenRouter/NVIDIA NIM completions require explicit provider selection or CLOUD_COMPLETION_ALLOW=1.",
      "OmniRoute/9Router are local gateway endpoints; their upstream cost tier is not verifiable and they are never automatic fallback providers.",
      "ALLOW_CLOUD_SMOKE_TESTS=1 is still required for cloud smoke tests."
    ]
  };
}
