# Chat Answer Fidelity

Chat Answer Fidelity makes shared-context chat preserve important facts from retrieved context cards.

Retrieval alone proves the router found relevant memory. Fidelity proves the final answer carried the important details forward.

## Doctrine

- Retrieval is not enough.
- Context must bind the answer.
- Small local models may compress and drop details.
- Chat can stay conversational, but it must preserve explicit field names and requirements.
- Receipts remain the source of truth for what was retrieved, what was required, and how the answer was repaired.

## Applies When

Chat fidelity validation runs for `chat` tasks when shared context is enabled and context cards are retrieved.

Examples:

```sh
npm run chat -- --provider qwen-small --message "Explain the PHP validator from Learning Lab in plain English" --use-context
npm run chat:fidelity:test
```

## What Gets Extracted

The validator extracts must-mention terms from retrieved cards:

- Learning Lab cards: explicit fields and requirements from the original compact request.
- SurfaceSpec cards: `fields[].name`, `fields[].label`, `fields[].storage_key`, or the card field summary.
- Snippet cards: language and obvious function names when available.
- Tags: only high-signal language tags, not every generic tag.

The validator also records warnings for terse answers, generic answers, context-missing claims when context was provided, and code-heavy answers when the user explicitly asked for plain English. These warnings do not fail factual fidelity by themselves.

## Repair Flow

For chat tasks with shared context:

1. Retrieve context cards.
2. Extract must-mention terms.
3. Add a compact context digest and must-preserve checklist to the prompt.
4. Run the provider.
5. Validate the answer against the must-mention terms.
6. Retry once with a correction prompt if terms are missing.
7. If the retry still omits terms, append a deterministic context note.
8. Write receipt metadata with retrieved cards, must-mention terms, missing terms, repair attempt, deterministic note status, and final fidelity status.

The deterministic note format is:

```text
Context detail preserved from retrieved card: selling timeline, notes.
```

## Receipt Fields

Chat receipts include:

- `retrievedContextCards`
- `chatFidelity.retrievedCards`
- `chatFidelity.mustMentionTerms`
- `chatFidelity.missingTermsBeforeRepair`
- `chatFidelity.repairAttempt`
- `chatFidelity.deterministic_context_note`
- `chatFidelity.finalFidelityStatus`
- `chatFidelity.finalMissingTerms`

## Non-Goals

- It does not force every tag into the answer.
- It does not load full artifacts into prompts.
- It does not change strict production contracts.
- It does not pretend the model read artifacts unless their contents were actually loaded.
