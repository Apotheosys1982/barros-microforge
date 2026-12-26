---
name: microforge-dependency-closure
description: "Check that a relocated console is independently runnable. Use only within the current operator authorization."
---

# Check that a relocated console is independently runnable

## Scope

Check that a relocated console is independently runnable. This specification grants no operating privileges.

## Prerequisites

Exact export, reviewed lockfiles, empty root and declared platform.

## Procedure

Run node tools/verify-source.mjs --desktop after package preparation. Exercise help and bridge startup, then remove a required import in a throwaway copy.

## Evidence

Platform, input digest, resolved package versions, cache origin and child exits.

## Failure conditions

Module or native binary missing, parent dependency used, negative copy passes. Stop the affected qualification and record what remains unresolved.

## Prohibited shortcuts

Never repair a test export using the operator checkout.

## Phase I-B acceptance

Use an empty npm cache, explicit Bun cache and both frozen locks. Record the separate Electrobun core acquisition and hashes. No model installation.
