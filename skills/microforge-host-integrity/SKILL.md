---
name: microforge-host-integrity
description: Check both runtime copies
---
# Check both runtime copies

## Prerequisites
Two locked installs and source archive.

## Procedure
Compare all runtime files to the verified tar and tagged source and check the generated application hash.

## Acceptance evidence
Version, lock, content and dependency manifest agree. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Checking the version string alone.
