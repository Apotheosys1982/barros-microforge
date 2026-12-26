---
name: microforge-terminal-behavior
description: "Verify real terminal execution and continuity. Use only within the current operator authorization."
---

# Verify real terminal execution and continuity

## Scope

Verify real terminal execution and continuity. This specification grants no operating privileges.

## Prerequisites

Trusted operator scope, synthetic root and disposable profile.

## Procedure

Run terminal:smoke. Independently type fresh arithmetic, verify file bytes, interrupt and resize, disconnect and attach via a new WebSocket. Close the owned session.

## Evidence

Fresh operands, result, helper states, session events and cleanup.

## Failure conditions

Echo-only result, helper failure hidden, readback mismatch or orphan process. Stop the affected qualification and record what remains unresolved.

## Prohibited shortcuts

No production commands, log dumping or accepting a prompt as execution.

## Phase I-B acceptance

Separate WebView keystrokes, browser controls and socket-level tests. Use fresh one-use upgrade tickets. Reject replay, invalid origin and expired tickets.
