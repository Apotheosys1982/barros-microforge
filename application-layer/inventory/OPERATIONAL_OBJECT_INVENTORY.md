# Operational Object Inventory

Generated for the MicroForge application-layer hardening pass.

## Canonical Registry

The machine-readable authority is under `application-layer/registry/`.

Registered object families:

- Workspaces: Codex workspace.
- Projects: MicroForge, WebMNEM Surface Compiler, Video Briefing Pages.
- Providers: Ollama, Apfel CLI, OpenRouter, NVIDIA NIM, mock.
- Workers: FactForge Qwen 8K, deprecated FactForge Qwen configuration, Ornith MicroForge v2, Gemma 4 Surface Briefing v1, DeepSeek MicroForge v1, Apfel Foundation Worker, Qwen Small, OpenRouter free model, NVIDIA NIM Llama 3.1 8B, and mock fixture.
- Modes: Chat, SurfaceSpec, Learning Lab, Snippet Forge, Terminal, Context Cache, Health.
- Context sources: live repository files, AGENTS.md, Shared Context Cache, receipts, reports.
- SurfaceSpec types: SurfaceSpec v0.1 and WebMNEM role surface input.
- Compilers: MicroForge SurfaceSpec export handoff, WebMNEM surface compiler, video briefing compiler.
- Tools: MicroForge CLI, webmnem-surface CLI, embedded terminal, Pi CLI, Codex CLI, Ollama CLI.
- Actions: generate, validate, export, compile, chat, learn, snippet, terminal, and agent fixture actions.
- Policies: local-first, cloud explicit, heavy worker explicit, validated input before compile, receipts, file inspection, fail-closed bindings, destructive confirmation, writable scope, provenance.
- Artifact types: SurfaceSpec JSON, ready-for-compiler SurfaceSpec, WebMNEM run, briefing HTML, chat markdown, code snippets.
- Validators: SurfaceSpec schema, request fidelity, output contracts, WebMNEM doctor, chat fidelity, secret scan.
- Receipt types: router task, SurfaceSpec export, WebMNEM compiler, application-layer receipt.
- Agent harnesses: Pi CLI, Codex CLI, embedded terminal.
- Escalation routes: FactForge to Ornith, FactForge to Gemma 4, explicit local-to-cloud.
- Resource profiles: local 8GB safe default, heavy local deliberate, cloud explicit only.

## Evidence Rule

Every active machine binding must point to repository files, config, reports, receipts, local command availability, or inspected workspace doctrine. Model memory is not an authority.
