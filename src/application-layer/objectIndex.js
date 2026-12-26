export function buildObjectIndex(registry) {
  const byType = new Map();
  const byId = new Map();
  for (const [type, objects] of Object.entries(registry.objects || {})) {
    byType.set(type, objects);
    for (const object of objects) {
      byId.set(`${type}:${object.id}`, object);
    }
  }
  return {
    get(type, id) {
      return byId.get(`${type}:${id}`) || null;
    },
    list(type) {
      return byType.get(type) || [];
    },
    has(type, id) {
      return byId.has(`${type}:${id}`);
    },
    entries() {
      return [...byId.entries()];
    }
  };
}
