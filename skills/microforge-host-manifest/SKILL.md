---
name: microforge-host-manifest
description: Validate the closed application manifest
---
# Validate the closed application manifest

## Prerequisites
Reviewed constants and schema hash.

## Procedure
Call validate on a pinned row, then add command, port and grant variants.

## Acceptance evidence
Only the original returns the frozen descriptor. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Treating an application manifest as executable instructions.
