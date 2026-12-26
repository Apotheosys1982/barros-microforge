---
name: microforge-host-install
description: Install an application offline
---
# Install an application offline

## Prerequisites
Primed cache, unoccupied root and reviewed release.

## Procedure
Register and approve install. Inspect a fresh slot and committed state file after build.

## Acceptance evidence
All approved assets validate before slot selection. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Serving the project directory.
