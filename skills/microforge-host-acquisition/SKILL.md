---
name: microforge-host-acquisition
description: Acquire approved GitHub supply
---
# Acquire approved GitHub supply

## Prerequisites
Explicit operator provisioning and license authority.

## Procedure
Run node platform/provision.mjs, compare downloaded bytes to the release checksum, tag and commit.

## Acceptance evidence
Bundle, commit and digest match independently. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Following latest or running install hooks.
