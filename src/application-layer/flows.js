import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { surfaceExport, surfaceLatest, surfacePreview } from "../surface-tools.js";
import { validateSurfaceSpecFile } from "../contracts/surfaceSpecValidator.js";
import { createApplicationLayerService } from "./queryService.js";
import { PROJECT_ROOT, WORKSPACE_ROOT } from "./registryLoader.js";

const execFileAsync = promisify(execFile);
const WEBMNEM_FIXTURE = path.join(WORKSPACE_ROOT, "10_websites", "_surface_compiler", "inputs", "ai-workflow-specialist.surface.json");

async function runCommand(command, args, options = {}) {
  try {
    const result = await execFileAsync(command, args, {
      cwd: options.cwd || PROJECT_ROOT,
      timeout: options.timeoutMs || 120000,
      maxBuffer: 1024 * 1024 * 8
    });
    return { ok: true, command, args, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    return { ok: false, command, args, stdout: error.stdout || "", stderr: error.stderr || "", error: error.message, code: error.code };
  }
}

function parseJsonMaybe(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function runSurfaceSpecToArtifactFlow({ compile = false } = {}) {
  const service = await createApplicationLayerService({ failClosed: false });
  const latest = await surfaceLatest().catch((error) => ({ ok: false, error: error.message }));
  if (!latest.ok || !latest.outputPath) {
    return {
      ok: false,
      flow: "surface_spec_to_artifact",
      error: "No valid latest SurfaceSpec is available. Run npm run surface:sample or a SurfaceSpec task first.",
      latest
    };
  }
  const validation = await validateSurfaceSpecFile(latest.outputPath);
  const policy = await service.evaluatePolicy("export_surface_spec", {
    surfaceSpecValidated: validation.ok,
    receiptExpected: true
  });
  if (policy.decision !== "allow") {
    return { ok: false, flow: "surface_spec_to_artifact", latest, validation, policy };
  }
  const exported = await surfaceExport(latest.outputPath);
  const eligibleCompilers = service.getCompilersForSurfaceSpecType("surface_spec_v0_1");
  const doctor = await runCommand("webmnem-surface", ["--json", "doctor"], { timeoutMs: 30000 });
  const doctorJson = parseJsonMaybe(doctor.stdout);
  let compileResult = null;
  if (compile) {
    compileResult = await runCommand("webmnem-surface", ["--json", "compile", "--input", WEBMNEM_FIXTURE], { timeoutMs: 180000 });
  }
  return {
    ok: Boolean(exported.ok && doctor.ok && (!compile || compileResult?.ok)),
    flow: "surface_spec_to_artifact",
    selectedWorkerId: "factforge_qwen_v3_8k",
    modeId: "surface_spec",
    actionId: compile ? "compile_webmnem_surface" : "export_surface_spec",
    surfaceSpecPath: latest.outputPath,
    validationStatus: validation.ok ? "passed" : "failed",
    exported,
    eligibleCompilers: eligibleCompilers.map((compiler) => ({ id: compiler.id, status: compiler.status })),
    webmnemDoctor: {
      ok: doctor.ok,
      state: doctor.ok ? "observed" : doctor.code === "ENOENT" ? "unavailable" : "failed",
      parsed: doctorJson,
      stderr: doctor.stderr
    },
    compile: compileResult ? {
      ok: compileResult.ok,
      fixtureInput: WEBMNEM_FIXTURE,
      parsed: parseJsonMaybe(compileResult.stdout),
      stderr: compileResult.stderr || compileResult.error || null
    } : {
      ok: null,
      skipped: true,
      reason: "Run app-layer:test --compile to execute the compiler-native WebMNEM fixture."
    }
  };
}

export async function runAgentToTestedChangeFlow() {
  const service = await createApplicationLayerService({ failClosed: false });
  const project = service.getObjectById("project", "microforge");
  const policy = await service.evaluatePolicy("run_agent_fixture", {
    agentChange: true,
    writableScope: "scratch/application-layer-agent-fixture",
    receiptExpected: true
  });
  if (policy.decision !== "allow") {
    return { ok: false, flow: "agent_to_tested_change",
    classification: "demonstration",
    agentAuthoredChange: false, policy };
  }
  const fixtureDir = path.join(PROJECT_ROOT, "scratch", "application-layer-agent-fixture");
  await fs.mkdir(fixtureDir, { recursive: true });
  const fixturePath = path.join(fixtureDir, "agent-change-proof.json");
  const value = {
    schemaVersion: "application-layer-agent-fixture.v1",
    projectId: project.id,
    harnessIds: ["pi_cli", "codex_cli"],
    changedAt: new Date().toISOString(),
    boundedScope: "scratch/application-layer-agent-fixture",
    note: "Safe fixture write proving registry-resolved project, harness, writable scope, and independent validation without launching an unconstrained agent."
  };
  await fs.writeFile(fixturePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  const parsed = JSON.parse(await fs.readFile(fixturePath, "utf8"));
  const probe = process.env.MICROFORGE_MODEL_FREE !== "1";
  const pi = !probe ? { ok:false } : await runCommand("pi", ["--help"], { timeoutMs: 10000 });
  const codex = !probe ? { ok:false } : await runCommand("codex", ["--version"], { timeoutMs: 10000 });
  return {
    ok: Boolean(parsed.projectId === "microforge" && pi.ok && codex.ok),
    flow: "agent_to_tested_change",
    classification: "demonstration",
    agentAuthoredChange: false,
    projectId: "microforge",
    workerId: "factforge_qwen_v3_8k",
    actionId: "run_agent_fixture",
    harnessIds: ["pi_cli", "codex_cli"],
    filesChanged: [fixturePath],
    probeState: probe ? "attempted" : "disabled",
    commandsRun: [
      ...(probe ? ["pi --help","codex --version"] : []),
      `node/read-json ${fixturePath}`
    ],
    testResults: {
      fixtureJsonParses: true,
      piAvailable: pi.ok,
      codexAvailable: codex.ok
    },
    policy
  };
}
