import { loadRegistry } from "./registryLoader.js";
import { resolveAuthority } from "./authorityResolver.js";
import { evaluatePolicy } from "./policyEngine.js";

export async function createApplicationLayerService(options = {}) {
  const registry = await loadRegistry(options);
  return {
    registry,
    getObjectById(type, id) {
      return registry.objectIndex.get(type, id);
    },
    listObjectsByType(type) {
      return registry.objectIndex.list(type);
    },
    getRelationshipsForObject(type, id) {
      return registry.relationshipIndex.forObject(type, id);
    },
    getWorkersForMode(modeId) {
      return registry.relationshipIndex.incoming("mode", modeId, "worker_allowed_in_mode")
        .map((relationship) => registry.objectIndex.get("worker", relationship.fromId))
        .filter(Boolean);
    },
    getActionsForMode(modeId) {
      return registry.relationshipIndex.outgoing("mode", modeId, "mode_permits_action")
        .map((relationship) => registry.objectIndex.get("action", relationship.toId))
        .filter(Boolean);
    },
    getCompilersForSurfaceSpecType(surfaceSpecTypeId) {
      return registry.relationshipIndex.outgoing("surfaceSpecType", surfaceSpecTypeId, "surface_spec_targets_compiler")
        .map((relationship) => registry.objectIndex.get("compiler", relationship.toId))
        .filter(Boolean);
    },
    getValidatorsForArtifactType(artifactTypeId) {
      return registry.relationshipIndex.incoming("artifactType", artifactTypeId, "validator_checks_artifact_type")
        .map((relationship) => registry.objectIndex.get("validator", relationship.fromId))
        .filter(Boolean);
    },
    getToolBindingForAction(actionId) {
      return registry.relationshipIndex.outgoing("action", actionId, "action_executed_by_tool")
        .map((relationship) => registry.objectIndex.get("tool", relationship.toId))
        .filter(Boolean);
    },
    getProjectSources(projectId) {
      return registry.relationshipIndex.outgoing("project", projectId, "project_exposes_source");
    },
    getEscalationRoute(workerId) {
      return registry.relationshipIndex.outgoing("worker", workerId, "escalation_route_promotes_worker")
        .map((relationship) => registry.objectIndex.get("escalationRoute", relationship.toId))
        .filter(Boolean);
    },
    getResourceProfile(workerId) {
      return registry.relationshipIndex.incoming("worker", workerId, "resource_profile_constrains_worker")
        .map((relationship) => registry.objectIndex.get("resourceProfile", relationship.fromId))
        .filter(Boolean);
    },
    async resolveAuthority(type, id) {
      return resolveAuthority(registry.objectIndex.get(type, id));
    },
    async evaluatePolicy(actionId, context = {}) {
      return evaluatePolicy({ registry, actionId, context });
    }
  };
}
