---
name: microforge-host-health
description: Verify real application behavior
---
# Verify real application behavior

## Prerequisites
Isolated browser and known synthetic scenario.

## Procedure
Compare release endpoint, application content, source-linked answer and deliberately damaged asset.

## Acceptance evidence
Valid evidence returned and damage degrades health. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Counting HTTP 200 as academic success.
