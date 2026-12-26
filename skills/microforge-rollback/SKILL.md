---
name: microforge-rollback
description: "Verify private source and prior executable recovery. Use only within the current operator authorization."
---

# Verify private source and prior executable recovery

## Scope

Verify private source and prior executable recovery. This specification grants no operating privileges.

## Prerequisites

Trusted external digest and independent protected restore directory.

## Procedure

Check SHA-256, extract with permissions, verify bundle and refs, overlay preserved source and compare contents. Verify archived app separately. Rehearse rollback only under explicit authority.

## Evidence

Restored source, modes, executable hashes and known limitations.

## Failure conditions

Corruption, missing refs, state loss or dependency on original files. Stop the affected qualification and record what remains unresolved.

## Prohibited shortcuts

Do not replace production or call source recovery a data rollback.

## Phase I-B acceptance

Capture the prior executable, settings, context and receipt digests. Reject a damaged candidate before activation. Restore an independent copy and observe a new task on the previous build.
