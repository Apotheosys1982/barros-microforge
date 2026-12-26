# Prompt Vs Registry Rules

## Registry Responsibilities

- Define operational objects.
- Define relationships between objects.
- Point to authoritative files, commands, reports, and receipts.
- Bind actions to tools and policies.
- Fail closed on unknown relationships or commands.
- Support health, drift, sync dry-runs, and bounded flows.

## Prompt Responsibilities

- Explain the current task to the selected model.
- Include accepted retrieved context when appropriate.
- Preserve mode-specific contracts.
- Avoid stuffing full artifacts unless explicitly loaded.

## What Prompts Must Not Do

- Invent project definitions from names.
- Replace registry bindings.
- Override validation.
- Enable cloud completion implicitly.
- Treat heavy local models as automatic fallback.
- Claim an artifact was read when only a context card was retrieved.
