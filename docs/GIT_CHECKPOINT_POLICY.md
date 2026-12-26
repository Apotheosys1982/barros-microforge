# Git Checkpoint Policy

MicroForge uses Git to protect the project code, contracts, local operator UI, CLI/TUI behavior, launcher scripts, configuration, docs, reports, and audit notes.

Tracked by default:

- `src/` router, provider, validation, context, bridge, TUI, launcher, and CLI code
- `desktop-electrobun/` source files, app UI files, Electrobun config, lockfiles, icons, and design reference docs
- `config/`, `schemas/`, `templates/`, `examples/`
- `launcher/`
- `docs/`, `reports/`, and `audit/`
- `README.md`, `package.json`, `package-lock.json`, `.env.example`

Not tracked by default:

- Dependency folders such as `node_modules/`
- Desktop build bundles such as `desktop-electrobun/build/`
- Runtime files under `runtime/`
- Generated receipts under `receipts/`
- Scratch outputs and compiler export artifacts under `scratch/`
- Shared context cache runtime data under `context/cache.jsonl`, `context/index.json`, and `context/embeddings/`
- Local `.env` files, API keys, tokens, certificates, and other secrets

The checkpoint is meant to make app behavior recoverable without committing volatile generated output or credentials.
