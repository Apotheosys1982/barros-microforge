---
name: microforge-host-grants
description: Verify authorization and denial
---
# Verify authorization and denial

## Prerequisites
Disposable owner session and synthetic state.

## Procedure
Propose and approve a start. Reject a stop. Exercise altered, expired, replayed and revoked requests.

## Acceptance evidence
Only a fresh grant changes service state. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Executing from a read procedure.
