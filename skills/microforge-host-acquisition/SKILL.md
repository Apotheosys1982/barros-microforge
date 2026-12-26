---
name: microforge-host-acquisition
description: Acquire approved GitHub supply
---
# Acquire approved GitHub supply

## Prerequisites
Explicit operator provisioning and license authority.

## Procedure
Follow RECOVERY.md. Verify both sets of permissions, acquire with node platform/acquire.mjs --authorized, check the runtime digest, install the locked platform dependencies and run node platform/provision.mjs. Compare bundle, tag, commit and application hash.

## Acceptance evidence
Bundle, commit and digest match independently. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Following latest or running install hooks.
