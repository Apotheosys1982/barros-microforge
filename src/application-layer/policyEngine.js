import fs from "node:fs/promises";
import path from "node:path";
import { APPLICATION_LAYER_ROOT } from "./registryLoader.js";

const POLICIES_PATH = path.join(APPLICATION_LAYER_ROOT, "policies", "policies.v1.json");

async function readPolicies() {
  const data = JSON.parse(await fs.readFile(POLICIES_PATH, "utf8"));
  return Array.isArray(data) ? data : data.policies || [];
}

function actionPolicyIds(registry, actionId) {
  const action = registry.objectIndex.get("action", actionId);
  const linked = registry.relationshipIndex.outgoing("action", actionId, "action_governed_by_policy").map((relationship) => relationship.toId);
  return [...new Set([...(action?.metadata?.policyIds || []), ...linked])];
}

export async function evaluatePolicy({ registry, actionId, context = {} }) {
  const policies = await readPolicies();
  const policyById = new Map(policies.map((policy) => [policy.id, policy]));
  const action = registry.objectIndex.get("action", actionId);
  if (!action) {
    return {
      ok: false,
      decision: "deny",
      actionId,
      policyIds: ["unknown_binding_fails_closed"],
      reasons: [`Unknown action: ${actionId}`]
    };
  }

  const policyIds = actionPolicyIds(registry, actionId);
  const reasons = [];
  let decision = "allow";

  for (const policyId of policyIds) {
    const policy = policyById.get(policyId) || registry.objectIndex.get("policy", policyId);
    if (!policy) {
      decision = "deny";
      reasons.push(`Missing policy binding: ${policyId}`);
      continue;
    }
    if (policyId === "cloud_requires_explicit_enablement" && context.providerType === "cloud" && !context.cloudExplicitlyEnabled) {
      decision = "deny";
      reasons.push("Cloud completion requires explicit enablement.");
    }
    if (policyId === "heavy_worker_requires_explicit_enablement" && context.workerId?.includes("ornith") && !context.heavyWorkerExplicitlySelected) {
      decision = "deny";
      reasons.push("Heavy local worker requires deliberate selection.");
    }
    if (policyId === "validated_spec_required_before_compile" && context.surfaceSpecValidated === false) {
      decision = "deny";
      reasons.push("Compiler action requires a validated SurfaceSpec or compiler-native validated input.");
    }
    if (policyId === "destructive_action_requires_confirmation" && context.destructive === true && !context.operatorConfirmed) {
      decision = decision === "deny" ? decision : "needs_confirmation";
      reasons.push("Destructive action requires operator confirmation.");
    }
    if (policyId === "writable_scope_required_for_agent_change" && context.agentChange === true && !context.writableScope) {
      decision = "deny";
      reasons.push("Agent file changes require a resolved writable scope.");
    }
    if (policyId === "consequential_action_requires_receipt" && context.receiptExpected === false) {
      decision = "deny";
      reasons.push("Consequential action must produce a receipt.");
    }
  }

  if (!reasons.length) reasons.push("All bound policies allow this action in the supplied context.");
  return {
    ok: decision === "allow",
    decision,
    actionId,
    policyIds,
    reasons
  };
}
