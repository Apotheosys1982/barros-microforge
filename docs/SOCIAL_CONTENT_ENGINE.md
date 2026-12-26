# Canonical Social Content Engine

The Canonical Social Content Engine turns the existing MicroForge source corpus and editorial state into one platform-agnostic social post draft per run.

## Operator Trigger

The canonical trigger is:

`@@MicroForgeSocialEngine GenerateNextCanonicalPost`

The local CLI equivalent is:

```sh
npm run social:generate
```

When the exact macro is entered in the MicroForge composer, the bridge intercepts it before ordinary Chat, grounding, model selection, or education repair. It calls the social engine directly and returns Social Engine metadata with `approval_required`.

Verify the dispatch path with:

```sh
npm run social:dispatch:test
```

The operator supplies no topic, audience, platform, or architecture concept. The application-layer state selects the next candidate.

## State And Authority

The engine reads these files before every run:

- `application-layer/social-content/source-corpus.v1.json`: factual source material and claim boundaries.
- `application-layer/social-content/editorial-doctrine.v1.json`: voice, structure, naming, claims, and output rules.
- `application-layer/social-content/audience-state.v1.json`: current audience and narrative direction.
- `application-layer/social-content/architecture-concepts.v1.json`: canonical concepts and plain-language translations.
- `application-layer/social-content/state/publication-ledger.v1.json`: publication memory and next sequence.

The source corpus establishes what may be claimed. The ledger prevents repeated pains, openings, analogies, architecture concepts, CTA text, questions, and immediate narrative shapes.

The worker also receives `capability-guidance.v1.json` plus the latest entries from `state/learning-log.v1.jsonl`. These are compact lessons distilled from prior contract failures; raw drafts are not injected into the next prompt.

## Output Contract

Each successful run creates exactly one concise Markdown draft at `scratch/outputs/social-content/` and one JSON receipt at `receipts/social-content/`. The draft is platform-agnostic, 2-3 paragraphs, and contains a recognizable business situation, the commercial consequence, the failed conventional response, one business truth, one registered architecture concept, one workplace analogy, careful implementation evidence, a practical consequence, a transactional bridge, and one closing business question.

The standalone post must not name MicroForge or present the system as a product advertisement. It must not contain headings, hashtags, citations, alternate versions, unsupported customer claims, guaranteed outcomes, or absolute security/privacy claims.

## Approval Boundary

Generation is not publication. Every draft is recorded as `approval_required` and `draft_not_published`. No social-platform API is called. Human review remains required before any external use.

## Validation And Recovery

The engine asks the selected local worker for a draft, validates the result against the editorial contract, and falls back to a deterministic source-bound draft if the worker returns invalid structure, prohibited naming, unsupported claims, repeated material, or more than one architecture concept. The receipt records the requested provider, selected provider when available, validation result, repair/fallback attempts, source IDs, output hash, and publication state.

When a provider draft fails, the engine stores a paired example under `application-layer/social-content/state/failure-examples/`, containing the failed draft, accepted fallback, exact validation errors, and distilled guidance. `state/generation-metrics.v1.json` tracks provider passes, provider failures, deterministic fallbacks, and rule-level failure counts across runs.

Use a non-mutating contract check with:

```sh
npm run social:test
```

Use `--dry-run` only through the JavaScript API when testing an integration without changing the ledger. The normal CLI command advances narrative and publication state by design.

## Health

```sh
npm run social:health
```

The health check verifies that every candidate concept exists and that each concept's source IDs resolve inside the source corpus.

The engine generates drafts only. It does not auto-publish, select platform destinations, or claim that a generated post is approved.
