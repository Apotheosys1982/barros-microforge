---
name: microforge-host-platform
description: Exercise the pinned executive
---
# Exercise the pinned executive

## Prerequisites
Verified rc.10 and model-free mode.

## Procedure
Call Host.inspect and compare counts and values to independent disk and HTTP observations.

## Acceptance evidence
Runtime participates with zero inference and correct output. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Counting imports as runtime proof.
