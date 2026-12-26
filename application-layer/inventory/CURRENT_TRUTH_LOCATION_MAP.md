# Current Truth Location Map

## Highest Authority

- Live repository files and generated artifacts.
- Application-layer registry after validation.
- Versioned schemas and policies.
- AGENTS.md workspace doctrine.
- Receipts and validated reports.
- Shared context cards.
- Runtime prompt summaries.
- Model memory.

## MicroForge Truth Locations

- Router behavior: `src/router.js`.
- CLI command surface: `src/index.js` and `package.json`.
- TUI behavior: `src/tui.js`.
- Bridge behavior: `src/bridge-server.js`, `src/bridge-routes.js`, `src/bridge-security.js`.
- Desktop GUI behavior: `desktop-electrobun/`.
- Process control: `src/process-control.js`.
- SurfaceSpec validation and export: `src/contracts/surfaceSpecValidator.js`, `src/surface-tools.js`.
- Context continuity: `src/context/`, `context/cache.jsonl`, `context/index.json`.
- Provider defaults: `config/providers.json`.
- Routing/resource policy: `config/routing-rules.json`, `config/resource-policy.json`.
- Worker identity: `models/*/Modelfile*` plus worker reports.
- Terminal implementation: `src/terminal/`, `desktop-electrobun/app/components/TerminalPanel.js`.
- Compiler evidence: `audit/embedded-terminal-implementation/COMPILER_TERMINAL_SMOKE_REPORT.md`.
- Generated proof: `receipts/` and `reports/`.

## Canonical Application-Layer Truth

- Object definitions: `application-layer/registry/*.json`.
- Relationships: `application-layer/registry/relationships.json`.
- Schemas: `application-layer/schemas/*.json`.
- Machine policies: `application-layer/policies/policies.v1.json`.
- Runtime loader/query/policy/sync code: `src/application-layer/`.
