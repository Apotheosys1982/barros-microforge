---
name: microforge-host-graphs
description: Qualify procedure graphs
---
# Qualify procedure graphs

## Prerequisites
Trusted registry and synthetic invalid plans.

## Procedure
Record dependencies, waves and invocation counts. Reject cycles, missing edges, excess size and aborted runs.

## Acceptance evidence
Negative controls reject before further operations. Preserve source revision, inputs, checksums and observed outcomes separately from the candidate.

## Failure conditions
Fail if the acceptance evidence is missing, contradictory or stale. Stop on unexpected effects.

## Prohibited shortcut
Accepting document-authored graphs.
