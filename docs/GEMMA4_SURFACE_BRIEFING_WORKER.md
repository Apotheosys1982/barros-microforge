# Gemma 4 SurfaceSpec And Briefing Worker

Gemma 4 SurfaceSpec and Briefing is a deliberate local Gemma worker for MicroForge.

## Role

- Generate complete compiler-ready SurfaceSpec JSON.
- Preserve requested fields, interaction requirements, actions, validation rules, and metadata.
- Write stronger technical/editorial copy for briefing pages.
- Summarize context cards, receipts, and artifact pointers.
- Handle normal chat when explicitly selected.

## Model

- Base: `gemma4:e2b-it-qat`
- Worker: `gemma4-surface-briefing:v1`
- Modelfile: `models/gemma4-surface-briefing/Modelfile.v1`
- Context target: 8192
- Runtime target: Ollama 0.30.5+, Flash Attention, q8 KV cache, one parallel request.
- Speculative/MTP decoding is not assumed for this QAT tag unless Ollama exposes proof.

## Policy

Gemma 4 is first-class and selectable, but it is not part of automatic provider routing.

This keeps FactForge Qwen 8K as the normal warm local worker while allowing Gemma 4 to be loaded deliberately for SurfaceSpec, briefing, and chat work.

## Commands

```bash
npm run gemma4:inventory
npm run gemma4:build
npm run gemma4:test -- --live
npm run gemma4:compare -- --live
```
