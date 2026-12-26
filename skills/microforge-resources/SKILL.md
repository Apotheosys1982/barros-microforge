---
name: microforge-resources
description: "Assess desktop resource changes on constrained hardware. Use only within the current operator authorization."
---

# Assess desktop resource changes on constrained hardware

## Scope

Assess desktop resource changes on constrained hardware. This specification grants no operating privileges.

## Prerequisites

Same runtime, cached inputs, fixed test profile, prior timing and shutdown criteria.

## Procedure

Sample first and repeat readiness, 20 ready probes, idle CPU and RSS after two seconds, active descendants and disk. Measure build and shutdown separately.

## Evidence

OS, hardware, samples, cache treatment, exclusions and prior comparator.

## Failure conditions

Sustained regression, surviving listener or missing resource disclosure. Stop the affected qualification and record what remains unresolved.

## Prohibited shortcuts

No repeated model downloads or extrapolation from one process to whole-machine load.

## Phase I-B acceptance

Measure 60 seconds or more of model-free work, with separate RSS, CPU and ready latencies. Measure cleanup before any fallback signal.
