> Historical evidence from July. Operator paths generalized. See [current qualification](../../BLACKBOX.md).

# Embedded Terminal Build Report

Timestamp: 2026-07-10T23:04:03Z

Status: passed

## Implemented

- Added a first-class Terminal sidebar view in the Electrobun GUI.
- Added Xterm.js rendering with FitAddon resize support.
- Added a Node-owned PTY backend using `@lydell/node-pty`.
- Added authenticated localhost WebSocket terminal transport on the existing bridge.
- Added terminal commands:
  - `npm run terminal:check`
  - `npm run terminal:smoke`
  - `npm run terminal:sessions`
  - `npm run terminal:cleanup`
- Preserved existing CLI, TUI, bridge routes, desktop launcher, and mode views.

## Verified

- Finder-launched installed app: `@home/Applications/MicroForge.app`
- Bridge listener: `127.0.0.1:38731`
- Real PTY session created through WebSocket.
- Commands verified through embedded terminal:
  - `zsh`
  - `pi`
  - `ollama`
  - `codex`
  - `git`
  - `npm`
  - `node`
  - `python3`
  - `php`
  - `webmnem-surface`
- Control behavior verified:
  - Ctrl-C
  - resize
  - cd
  - ANSI color
  - multiple sessions
  - close session
  - restart session
  - cleanup

## Important Fix

The desktop bridge cannot be spawned with stdio ignored. When bridge stdin/stdout/stderr were `/dev/null`, Node child runtimes launched inside the PTY hung on commands like `node -e 'console.log(789)'`.

The fix was to spawn the desktop bridge with live stdio pipes. After that, Node, npm, Python, PHP, Ollama, Pi, Codex, and compiler commands executed correctly inside the installed app terminal.
