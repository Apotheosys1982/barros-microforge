import fs from "node:fs/promises";
import path from "node:path";
import { detectAllProviders, findReceiptForOutput, PROJECT_ROOT, REPORT_FILES, runTask } from "./router.js";
import { makeSurfaceSpecTask, SURFACE_SPEC_REQUIRED_KEYS } from "./contracts/surfaceSpecContract.js";
import { validateSurfaceSpecFile } from "./contracts/surfaceSpecValidator.js";

const REPORTS_DIR = path.join(PROJECT_ROOT, "reports");
const RECEIPTS_DIR = path.join(PROJECT_ROOT, "receipts");
const READY_DIR = path.join(PROJECT_ROOT, "scratch", "review", "ready-for-compiler");
const SAMPLE_INSTRUCTION = "Create a SurfaceSpec for a local service business lead capture page for a towing company dispatcher applicant workflow. The surface should collect candidate name, phone, email, availability, dispatch experience, typing speed, and notes, then produce a receipt for human review.";

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function ensureDirs() {
  await Promise.all([REPORTS_DIR, RECEIPTS_DIR, READY_DIR].map((dir) => fs.mkdir(dir, { recursive: true })));
}

async function writeMarkdown(filePath, lines) {
  await fs.writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

async function listSurfaceOutputs() {
  const outputDir = path.join(PROJECT_ROOT, "scratch", "outputs");
  const files = await fs.readdir(outputDir).catch(() => []);
  const entries = [];
  for (const file of files.filter((item) => item.endsWith(".json") && item.includes("surface-spec"))) {
    const filePath = path.join(outputDir, file);
    const stat = await fs.stat(filePath).catch(() => null);
    if (stat) entries.push({ filePath, mtimeMs: stat.mtimeMs });
  }
  return entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

async function readJsonSafe(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return null;
  }
}

function surfaceSummary(spec) {
  if (!spec || typeof spec !== "object") return null;
  return {
    title: spec.title || null,
    surface_type: spec.surface_type || null,
    topLevelKeys: Object.keys(spec),
    fields: Array.isArray(spec.fields) ? spec.fields.map((field) => field.label || field.name || field.storage_key).filter(Boolean) : [],
    sections: Array.isArray(spec.sections) ? spec.sections.map((section) => section.heading || section.section_id).filter(Boolean) : [],
    actions: Array.isArray(spec.actions) ? spec.actions.map((action) => action.label || action.action_id).filter(Boolean) : []
  };
}

export async function writeSurfaceSpecBuildReport(extra = {}) {
  await ensureDirs();
  const files = [
    "schemas/surface-spec.v0.1.schema.json",
    "schemas/surface-spec.required-keys.json",
    "templates/surface-spec.blank.json",
    "templates/surface-spec.lead-capture.json",
    "templates/surface-spec.dashboard.json",
    "templates/surface-spec.pdf-guide-helper.json",
    "templates/surface-spec.marketplace-listing.json",
    "examples/surface-spec.real-estate-seller-lead.json",
    "examples/surface-spec.local-service-lead.json",
    "examples/surface-spec.ai-skill-pack-listing.json",
    "src/tasks/surface-spec.json",
    "src/contracts/surfaceSpecContract.js",
    "src/contracts/surfaceSpecRepair.js",
    "src/contracts/surfaceSpecValidator.js",
    "docs/SURFACE_SPEC_DSL.md"
  ];
  const presence = [];
  for (const file of files) {
    try {
      await fs.access(path.join(PROJECT_ROOT, file));
      presence.push([file, "present"]);
    } catch {
      presence.push([file, "missing"]);
    }
  }
  return await writeMarkdown(path.join(REPORTS_DIR, "SURFACE_SPEC_DSL_BUILD_REPORT.md"), [
    "# SurfaceSpec DSL Build Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Contract",
    "",
    "SurfaceSpec v0.1 is the strict JSON DSL for small surfaces, workflows, dashboards, lead tools, PDF helpers, receipt pages, calculators, listing pages, and static product surfaces.",
    "",
    "## Required Keys",
    "",
    ...SURFACE_SPEC_REQUIRED_KEYS.map((key) => `- ${key}`),
    "",
    "## Files",
    "",
    ...presence.map(([file, status]) => `- ${status}: ${file}`),
    "",
    "## Last Run",
    "",
    "```json",
    JSON.stringify(extra, null, 2),
    "```"
  ]);
}

export async function surfaceValidate(filePath) {
  await ensureDirs();
  const absolutePath = path.resolve(PROJECT_ROOT, filePath);
  const result = await validateSurfaceSpecFile(absolutePath);
  await writeMarkdown(path.join(REPORTS_DIR, "SURFACE_SPEC_VALIDATION_REPORT.md"), [
    "# SurfaceSpec Validation Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `File: ${absolutePath}`,
    `Status: ${result.ok ? "passed" : "failed"}`,
    "",
    "## Checks",
    "",
    ...result.checks.map((check) => `- ${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`)
  ]);
  await writeSurfaceSpecBuildReport({ lastValidation: { file: absolutePath, ok: result.ok } });
  return {
    ok: result.ok,
    status: result.ok ? "passed" : "failed",
    outputPath: absolutePath,
    checks: result.checks,
    errors: result.errors,
    reportPath: path.join(REPORTS_DIR, "SURFACE_SPEC_VALIDATION_REPORT.md")
  };
}

export async function surfaceLatest() {
  await ensureDirs();
  const [latest] = await listSurfaceOutputs();
  if (!latest) {
    return { ok: false, error: "No SurfaceSpec outputs found in scratch/outputs." };
  }
  const validation = await surfaceValidate(latest.filePath);
  return {
    ok: validation.ok,
    outputPath: latest.filePath,
    validationStatus: validation.status,
    summary: surfaceSummary(await readJsonSafe(latest.filePath)),
    receipt: await findReceiptForOutput(latest.filePath)
  };
}

export async function surfacePreview(filePath = null) {
  await ensureDirs();
  const resolvedPath = filePath ? path.resolve(PROJECT_ROOT, filePath) : (await surfaceLatest()).outputPath;
  if (!resolvedPath) return { ok: false, error: "No SurfaceSpec file available for preview." };
  const validation = await surfaceValidate(resolvedPath);
  const spec = await readJsonSafe(resolvedPath);
  return {
    ok: validation.ok,
    outputPath: resolvedPath,
    validationStatus: validation.status,
    summary: surfaceSummary(spec),
    errors: validation.errors
  };
}

export async function surfaceCompare(leftPath = null, rightPath = null) {
  await ensureDirs();
  const outputs = await listSurfaceOutputs();
  const left = leftPath ? path.resolve(PROJECT_ROOT, leftPath) : outputs[0]?.filePath;
  const right = rightPath ? path.resolve(PROJECT_ROOT, rightPath) : outputs[1]?.filePath;
  if (!left || !right) return { ok: false, error: "Need two SurfaceSpec files to compare." };
  const leftSpec = await readJsonSafe(left);
  const rightSpec = await readJsonSafe(right);
  const leftSummary = surfaceSummary(leftSpec);
  const rightSummary = surfaceSummary(rightSpec);
  return {
    ok: Boolean(leftSummary && rightSummary),
    leftPath: left,
    rightPath: right,
    differences: {
      titleChanged: leftSummary?.title !== rightSummary?.title,
      surfaceTypeChanged: leftSummary?.surface_type !== rightSummary?.surface_type,
      fieldsAdded: (leftSummary?.fields || []).filter((field) => !(rightSummary?.fields || []).includes(field)),
      fieldsRemoved: (rightSummary?.fields || []).filter((field) => !(leftSummary?.fields || []).includes(field)),
      sectionCount: [leftSummary?.sections?.length || 0, rightSummary?.sections?.length || 0],
      actionCount: [leftSummary?.actions?.length || 0, rightSummary?.actions?.length || 0]
    }
  };
}

export async function surfaceSample() {
  await ensureDirs();
  const providers = await detectAllProviders();
  const task = makeSurfaceSpecTask({
    instruction: SAMPLE_INSTRUCTION,
    provider: "apfel",
    fallbackPolicy: "local_only",
    saveAs: "surface-spec-sample-towing-dispatcher"
  });
  const result = await runTask(task, { providerStatuses: providers });
  const surfaceValidation = result.outputPath ? await surfaceValidate(result.outputPath) : null;
  const receiptPath = path.join(RECEIPTS_DIR, `surface-spec-sample-run-${stamp()}.md`);
  await writeMarkdown(receiptPath, [
    "# SurfaceSpec Sample Run Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Provider: ${result.providerSelected}`,
    `Task ID: ${result.taskId}`,
    `Router validation: ${result.validationStatus}`,
    `SurfaceSpec validation: ${surfaceValidation?.status || "not_run"}`,
    result.outputPath ? `Output: ${result.outputPath}` : "Output: none",
    result.receiptPath ? `Router receipt: ${result.receiptPath}` : "Router receipt: none",
    "",
    "Instruction:",
    SAMPLE_INSTRUCTION
  ]);
  await writeSurfaceSpecBuildReport({
    sample: {
      ok: Boolean(result.ok && surfaceValidation?.ok),
      outputPath: result.outputPath,
      receiptPath
    }
  });
  return {
    ok: Boolean(result.ok && surfaceValidation?.ok),
    disposition: result.validationStatus === "failed_mock_only" ? "policy-rejected" :
      (result.ok && surfaceValidation?.ok ? "validated" : "failed"),
    result,
    surfaceValidation,
    receiptPath
  };
}

export async function surfaceExport(filePath) {
  await ensureDirs();
  const validation = await surfaceValidate(filePath);
  if (!validation.ok) {
    return {
      ok: false,
      status: "failed",
      errors: validation.errors,
      reportPath: validation.reportPath
    };
  }
  const absolutePath = path.resolve(PROJECT_ROOT, filePath);
  const receipt = await findReceiptForOutput(absolutePath);
  const baseName = path.basename(absolutePath).replace(/\.json$/i, "");
  const exportPath = path.join(READY_DIR, `${baseName}.surface-spec.v0.1.json`);
  await fs.copyFile(absolutePath, exportPath);
  const exportReceiptPath = path.join(RECEIPTS_DIR, `surface-export-test-${stamp()}.md`);
  await writeMarkdown(exportReceiptPath, [
    "# SurfaceSpec Export Receipt",
    "",
    `Timestamp: ${new Date().toISOString()}`,
    `Source: ${absolutePath}`,
    `Export: ${exportPath}`,
    `Validation: ${validation.status}`,
    `Router receipt: ${receipt?.receiptPath || "not_found"}`,
    `Repair status: ${receipt?.receipt?.attempts?.some((attempt) => attempt.repaired) ? "repaired" : "none_recorded"}`,
    "",
    "Export requires passing SurfaceSpec structure and request-fidelity validation."
  ]);
  await writeSurfaceSpecBuildReport({ export: { source: absolutePath, exportPath, exportReceiptPath } });
  return {
    ok: true,
    status: "exported",
    sourcePath: absolutePath,
    exportPath,
    exportReceiptPath,
    routerReceiptPath: receipt?.receiptPath || null,
    readyForCompilerDir: READY_DIR,
    reportPath: path.join(REPORTS_DIR, "SURFACE_SPEC_DSL_BUILD_REPORT.md")
  };
}
