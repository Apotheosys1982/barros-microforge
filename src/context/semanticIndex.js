export function semanticIndexAvailable() {
  return false;
}

export async function rebuildSemanticIndex() {
  return {
    ok: true,
    enabled: false,
    note: "Semantic retrieval is optional and not configured. Keyword retrieval remains available."
  };
}

export async function semanticSearchCards() {
  return [];
}
