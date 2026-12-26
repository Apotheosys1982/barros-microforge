# Shared Context Cache

The Shared Context Cache is MicroForge's local continuity layer.

It does not replace receipts, and it does not move artifacts out of `scratch/outputs/`.
It writes compact JSONL context cards that summarize what happened and point back to the artifact and receipt.

## Doctrine

- Receipts remain the source of truth.
- Artifacts remain on disk.
- Context cards summarize and point.
- Full artifacts are not stuffed into prompts unless the user explicitly asks for that.
- Chat mode may read relevant context by default.
- Strict production modes read shared context only when explicitly enabled.
- Keyword retrieval works without embeddings.
- Semantic retrieval is optional and can be added later.

## Storage

- Cards: `context/cache.jsonl`
- Keyword index: `context/index.json`
- Optional embeddings: `context/embeddings/`

## Card Shape

```json
{
  "card_id": "string",
  "timestamp": "iso",
  "mode": "surface-spec|snippet-forge|learning-lab|chat|system",
  "task_type": "string",
  "provider": "string",
  "title": "string",
  "summary": "string",
  "tags": [],
  "language": "string|null",
  "surface_type": "string|null",
  "artifact_path": "string|null",
  "receipt_path": "string|null",
  "validation_status": "passed|failed|skipped",
  "repair_status": "none|provider_repair|deterministic_repair",
  "safe_for_context": true
}
```

## Commands

```sh
npm run context:recent
npm run context:search -- "php validation"
npm run context:card -- ctx_id_here
npm run context:rebuild
npm run context:test
npm run chat:fidelity:test
npm run chat -- --provider qwen-small --message "Explain the PHP validator from Learning Lab" --use-context
```

## Mode Behavior

Chat mode retrieves relevant context cards by default and adds only a compact digest to the prompt.

SurfaceSpec and snippet tasks write cards after each run, but they only read shared context when `use_shared_context` or `--use-context` is explicitly enabled.

Learning Lab writes concept cards and can retrieve prior topic cards when enabled from the TUI or task input.

The cache filters out unsafe cards and never stores raw environment files, raw credentials, or full artifact content.

Chat mode also runs answer fidelity validation when shared context is used. It extracts must-mention fields and requirements from retrieved cards, retries once if the answer drops them, and records the fidelity status in the receipt. See `docs/CHAT_ANSWER_FIDELITY.md`.
