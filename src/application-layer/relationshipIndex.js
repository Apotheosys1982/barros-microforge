export function buildRelationshipIndex(registry) {
  const relationships = registry.relationships || [];
  const from = new Map();
  const to = new Map();
  for (const relationship of relationships) {
    const fromKey = `${relationship.fromType}:${relationship.fromId}`;
    const toKey = `${relationship.toType}:${relationship.toId}`;
    if (!from.has(fromKey)) from.set(fromKey, []);
    if (!to.has(toKey)) to.set(toKey, []);
    from.get(fromKey).push(relationship);
    to.get(toKey).push(relationship);
  }
  return {
    all: relationships,
    forObject(type, id) {
      return [
        ...(from.get(`${type}:${id}`) || []),
        ...(to.get(`${type}:${id}`) || [])
      ];
    },
    outgoing(type, id, relationshipType = null) {
      return (from.get(`${type}:${id}`) || []).filter((relationship) => !relationshipType || relationship.type === relationshipType);
    },
    incoming(type, id, relationshipType = null) {
      return (to.get(`${type}:${id}`) || []).filter((relationship) => !relationshipType || relationship.type === relationshipType);
    }
  };
}
