# SurfaceSpec DSL v0.1

SurfaceSpec is the strict JSON contract between a natural-language request and a compiler-consumable surface definition.

The model does not invent the DSL. The router defines the form, providers fill the form, validators reject invalid output, and the compiler consumes only validated specs.

## Pipeline

1. Human writes a plain-English request.
2. Apfel or another provider fills the SurfaceSpec v0.1 JSON contract.
3. The router may deterministically repair provider drafts that are valid JSON but incomplete.
4. The router validates required keys, enums, nested field shape, security boundaries, receipt settings, and compiler targets.
5. Codex or a big model may repair or enrich the same contract later.
6. The PHP compiler or future surface compiler consumes a validated JSON file.

Raw provider drafts that require repair are saved under `scratch/review/`. Accepted outputs under `scratch/outputs/` are the repaired, validated SurfaceSpec JSON files.

## Required Top-Level Keys

See `schemas/surface-spec.required-keys.json`.

## Schema

See `schemas/surface-spec.v0.1.schema.json`.

## Rules

- Return strict JSON only.
- Do not use markdown fences.
- Do not include explanations.
- Do not change the schema.
- Put missing facts in `inputs.missing_info`.
- Put reasonable assumptions in `inputs.assumptions`.
- Always include `receipt`, `security_boundaries`, and `compiler_targets`.
- Use `surface_type: "other"` only when none of the known surface types fit, and include `metadata.other_surface_type_reason`.

## Compiler Bridge

Validated specs can be exported to:

`scratch/review/ready-for-compiler/`

using:

```sh
npm run surface:export -- scratch/outputs/file.json
```
