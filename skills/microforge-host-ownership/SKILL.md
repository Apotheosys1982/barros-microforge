---
name: microforge-host-ownership
description: Operate an owned service
---
# Operate an owned service

## Prerequisites
Disposable install and dedicated port.

## Procedure
Test occupied port, start, restart and stop. Probe the exact port and owner after each action.

## Acceptance evidence
Conflict preserves prior listener and quit releases owned listeners. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Killing unrelated processes.
