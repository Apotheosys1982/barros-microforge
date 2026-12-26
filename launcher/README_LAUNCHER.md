# Candidate launcher

Use [RESTORATION.md](../RESTORATION.md) in a new profile. Only the source build is the evaluation target. The C wrapper computes a per-user support directory. No login service is removed or installed by ordinary startup. Installation and historical Finder checks are separate operations outside Phase I.

## Historical launcher record
# MicroForge Launcher

The launcher is the normal local entry point for MicroForge on macOS.

Confirmed working fallback:

```text
launcher/MicroForge.command
```

Final native app path for macOS permissions:

```text
~/Applications/MicroForge.app
```

Finder Applications copy:

```text
/Applications/MicroForge.app
```

Developer commands:

```sh
npm run launcher:build
npm run launcher:open
npm run launcher:health
npm run launcher:stop
npm run launcher:install-local
```

`npm run launcher:install-local` copies the native launcher to `~/Applications/MicroForge.app`, also attempts to copy it to `/Applications/MicroForge.app`, removes quarantine on a best-effort basis, and ad-hoc signs the app on a best-effort basis.

The installed native app embeds the Electrobun app and uses this writable runtime project:

```text
~/Library/Application Support/MicroForge/project
```

Behavior:

- Starts the MicroForge bridge on `127.0.0.1:38731` only when it is not already healthy.
- Reuses a healthy bridge if one is already running.
- Refuses to kill unknown processes if the bridge port is occupied by something unhealthy.
- Writes owned bridge PID/state under `runtime/`.
- Opens `desktop-electrobun/build/dev-macos-arm64/MicroForge-dev.app`.
- Stops only a launcher-owned bridge recorded in `runtime/microforge-bridge.pid`.

Safety:

- The launcher does not enable cloud completions.
- The launcher does not enable `ornith:9b`.
- The launcher does not kill Ollama, Chrome, Terminal, or unrelated user apps.
- Receipts and artifacts remain the source of truth.
- No admin privileges are required.
- Finder native launch should not need `~/Documents` access after `launcher:install-local`, because the installed app no longer executes from the development checkout. If Finder still blocks, grant Full Disk Access to `~/Applications/MicroForge.app`.

Reports:

- `reports/DESKTOP_LAUNCHER_REPORT.md`
- `reports/LAUNCHER_HEALTH_REPORT.md`
- `reports/LAUNCHER_PROCESS_REPORT.md`
