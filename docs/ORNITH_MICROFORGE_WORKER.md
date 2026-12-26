# Ornith MicroForge Worker

Ornith MicroForge is the deliberate local coding worker for MicroForge.

It is not the always-warm local context model. FactForge Qwen keeps that role.

## Role Split

- FactForge Qwen: local context analyst, SurfaceSpec drafter, receipt interpreter, artifact explainer.
- Ornith MicroForge: code snippets, small patch plans, validators, schema helpers, test fixtures, compiler helper code, and Learning Lab code examples.

## Model

- Base: `ornith:9b`
- Hardened tag: `ornith-microforge:v2`
- Modelfile: `models/ornith-microforge/Modelfile.v2`
- Context target: `8192`
- Keep alive: `30m`

## Safety

Ornith is heavy, but it is available for deliberate selection. It should stay out of automatic routing unless explicitly chosen.

Runtime gates:

- `ORNITH_ENABLE_LIVE=true`
- `ORNITH_ALLOW_HEAVY=1`

Set either value to false/0 when you want to temporarily lock it out.

This prevents routine health checks, GUI refreshes, or auto routing from loading the 9B model unexpectedly.

## Commands

```bash
npm run ornith:inventory
npm run ornith:build
npm run ornith:test -- --live
```

`ornith:test` runs a live code-only PHP validator task through the normal router so validation, output files, and receipts remain authoritative.
