# MicroForge

<a href="https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.3"><img src="docs/badges/release.svg" alt="Evaluation rc.3"></a> <a href="BLACKBOX.md"><img src="docs/badges/terminal.svg" alt="10 of 10 Finder trials passed on one Mac"></a>

**A local AI operator console for macOS** · Built by BARROS under the engineering direction of John P. Barros III.

<a href="RESTORATION.md"><img src="docs/badges/start.svg" alt="Start here"></a> <a href="ARCHITECTURE.md"><img src="docs/badges/design.svg" alt="Read architecture"></a> <a href="BLACKBOX.md"><img src="docs/badges/receipt.svg" alt="Inspect BLACKBOX"></a> <a href="RECOVERY.md"><img src="docs/badges/restore.svg" alt="Verify recovery"></a>

[**Evaluation release · v0.1.0-rc.3**](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.3) · [Visual briefing](https://microforge-video-briefing.netlify.app/) · [Changes](CHANGELOG.md) · [Operator boundaries](SECURITY.md) · [Agent guide](AGENTS.md)

MicroForge brings a real shell, structured worker requests and execution receipts into one desktop workspace. An operator can run a command, inspect its output, check a generated artifact and revisit the evidence after restarting the bridge. The CLI also works independently of the desktop.

![MicroForge console with Current chat, SurfaceSpec, Learning Lab, Snippet Forge, Terminal, Context Cache and Receipts](docs/console.png)

*Operator interface captured in Chrome against the local bridge with synthetic state. The model selector displays configuration. No model was loaded for this capture.*

## Native terminal · v0.1.0-rc.3

Select **Terminal** to start the connection. The panel waits for a running shell before it accepts input or shows **connected**. Switch to **Current chat** and back to check the selected process and previous output. If a previous shell is unavailable, choose **New** to start another.

Ten consecutive Finder trials on one Apple silicon Mac produced the expected files and exited cleanly. Some trials required window reactivation to confirm focus. The Git tag identifies this release. Package versions remain at 0.1.0.

[What changed](RELEASE-NOTES.md) · [Native evaluation](RESTORATION.md#finder-evaluation-on-an-independent-macos-login) · [Verification and limits](BLACKBOX.md)

## Try one workflow

With an Apple Silicon Mac, Node.js 20 or newer, npm, Git, Python 3 and zsh, start in a fresh disposable account. Review the [evaluation terms](LICENSE) and [security guidance](SECURITY.md) first.

~~~sh
# Start in the reviewed source export for this candidate.
export MICROFORGE_MODEL_FREE=1 MICROFORGE_STRICT_PORT=1
npm ci --ignore-scripts --no-audit --no-fund
node tools/verify-source.mjs
node src/index.js app-layer:validate
node tools/operator-contracts.mjs
node tools/phase-ib.mjs
node tools/terminal-lifecycle.mjs
node src/index.js terminal:smoke
~~~

The terminal check starts a local PTY, calculates a fresh value and checks the resulting file. Look for `smoke.proof`, the helper results and the process exit code. A helper that is required but fails must fail the run. This path needs no model weights or cloud account.

## What you can inspect

| Area | Implementation | What to look for |
|---|---|---|
| Native console | [Electrobun entry](desktop-electrobun/src/main.ts) · [Browser interface](desktop-electrobun/app) | Startup, bridge ownership and lifecycle |
| Execution | [Terminal](src/terminal) · [Bridge](src/bridge-server.js) | PTY, WebSocket attachment and cleanup |
| Worker routing | [Router](src/router.js) · [Providers](src/providers) | Deterministic, mock and optional model paths |
| Governance | [Registry](application-layer/registry) · [Checks](tools/operator-contracts.mjs) | Required capabilities, validation and refusal |
| Continuity | [Context](src/context) · [Skills](skills/catalog.json) | Project-scoped lookup, receipt handling and ten maintenance procedures |

## Where the restoration stands

This source preview preserves the console and corrects missing dependencies, false success results and a desktop shutdown defect. The public distribution starts with empty publication history and omits historical workstation credential discovery.

The shell runs with the operator’s operating-system permissions. Use a trusted, single-user evaluation environment. Native keyboard input and menu quit were exercised on Apple silicon during development. Separate macOS accounts, Intel, live inference and organizational isolation remain unqualified. The visual briefing describes the project’s history. The [verification record](BLACKBOX.md) describes the tested boundaries.

[Release archive](https://github.com/Apotheosys1982/barros-microforge/releases) · [Report a reproducible problem](https://github.com/Apotheosys1982/barros-microforge/issues/new/choose) · [Third-party notices](NOTICE.md) · [ShieldCN sources](docs/badges/sources.txt)
