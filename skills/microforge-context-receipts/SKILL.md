---
name: microforge-context-receipts
description: "Check context retrieval and receipt survival. Use only within the current operator authorization."
---

# Check context retrieval and receipt survival

## Scope

Check context retrieval and receipt survival. This specification grants no operating privileges.

## Prerequisites

Temporary workspace, two fresh project markers and one default context.

## Procedure

Generate cards for each marker, query by project, issue a labeled mock task and restart the bridge. Compare receipt filename, bytes and card ID.

## Evidence

Project results, receipt hashes, card identity and restart disposition.

## Failure conditions

Cross-project match or missing reference on restart. Stop the affected qualification and record what remains unresolved.

## Prohibited shortcuts

Do not mistake metadata, a navigation label or a live PTY for durable thread storage.

## Phase I-B acceptance

Include the legacy default scope. Compare three project IDs and receipt bytes again after two restarts. Missing or foreign cards must return unavailable.
