# Duplicate And Drift Report

## Duplicate Truth Sources

- Provider identity exists in both `config/providers.json` and worker registry entries.
- Resource policy exists in `config/resource-policy.json`, `config/routing-rules.json`, and resource profile registry entries.
- Worker capability exists in Modelfiles, provider config, reports, and registry relationships.
- Compiler readiness exists in skill docs, compiler README, terminal audit reports, and compiler registry entries.
- Context authority exists in AGENTS.md, Shared Context Cache, receipts, and runtime prompt builders.

## Hardening Decision

The registry does not delete these sources. It points at them and fails closed when relationships or bindings are unknown. The repository files, reports, receipts, and generated artifacts remain the source evidence.

## Drift Checks

`npm run app-layer:drift` compares:

- Registry worker model tags against Ollama inventory.
- Registry worker provider bindings against `config/providers.json`.
- Desired Pi model entries against `~/.pi/agent/models.json` and `~/.pi/agent/settings.json`.

`npm run app-layer:sync:dry-run` reports the same state without writing.

`npm run app-layer:sync:apply` may add missing Pi model entries and back up Pi config first. It does not rewrite MicroForge provider config.
