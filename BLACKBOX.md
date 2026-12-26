# Verification record

## v0.1.0-rc.3 · Native terminal evaluation

[Qualified revision](https://github.com/Apotheosys1982/barros-microforge/commit/0c002f2c4f53762d7138aa3297d98b00194677d2) · [Release and SHA-256 assets](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.3)

The rc.2 installation trial accepted keyboard input in one of three launches. The earlier two development runs below used a different series. In a separate diagnostic a hidden WebView delayed the animation callback responsible for mounting Terminal. A remount could also leave the session picker empty. The controller now connects independently of painting, waits for the active shell and repopulates the view on return.

| Check | Result and scope |
|---|---|
| Finder → WebView → menu Quit | 10 consecutive launches of one candidate build on the current Apple silicon login. An operator confirmed visible activity. Native UI automation entered each new calculation. |
| Independent verification | All ten files matched the arithmetic and expected bytes. Each selected PID matched the observed shell. One running shell per sample, no surviving tracked processes or open listener after Quit. |
| Session behavior | Minimize and restore, view switching, native Control-C and window zoom. A second client checked resize, interruption and reattachment on each live PTY after the keyboard proof. |
| Regression | Five operator contracts, three Phase I-B checks, three controller tests and three real terminal smoke trials passed on the candidate. Controller tests use transport and rendering doubles. |

The release adds documentation, badges and corresponding integrity metadata to the qualified parent. The downloadable BLACKBOX.json separates candidate observations from checks on the release archive. Compare the SHA-256 inventory with a trusted copy of the tagged source.

Desktop automation paused during trials 1–3. Screen capture and focus retries affected trials 4–7. Each continued in the same shell. Immediate focus is unproven. The cause of a separate earlier command-line smoke timeout remains unknown. A forced loss of native transport was not tested. These trials cover one login, model-free operation and verified cached dependencies. They do not establish reliability rates, fresh-account portability, Intel support, live inference or production isolation.

## Phase I-B · v0.1.0-rc.2

The reviewed runtime ran on an Apple silicon Mac in a disposable directory under the existing login. Two Finder trials created a single PTY each. The native WebView wrote a computed result, retained the shell on remount and responded to interrupt and resize. Both menu quits released the tracked processes and listener. Damaged source failed validation despite a zero outer launcher exit. Require positive readiness and independent disk readback. A launch under Documents stalled during development. The cause remains uncertain. Use an isolated directory with normal access.

Five model-free checks withheld success under ordinary process visibility. These covered the optional worker, application aggregate, synchronization, drift and mock-only surface sample. The earlier six-check restricted result includes process visibility. Do not infer live integration.

Use the release assets for the exact revision and trial scope. Same-account qualification cannot establish independent-login portability.

## Phase I · v0.1.0-rc.1

**Scope** · Apple Silicon macOS 26.5.2, 8 GiB, Node 26.0.0, npm 11.12.1 and Bun 1.3.14. Disposable home and synthetic records. Runtime checks restricted to loopback. Native dependencies restored from a verified local cache.

The [prerelease](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.1) carries a separate JSON receipt bound to its Git commit. Verify the downloaded bytes with SHA256SUMS. The input inventory detects differences against recorded files. An independent copy of the release digest is needed to establish trust.

### What the checks measure

| Evidence | Interpretation |
|---|---|
| Source preflight, registry validation and five operator contracts | Check local inputs, required capabilities, origin handling, environment filtering, proof of execution and model-free behavior. |
| Browser and PTY harness | Type fresh arithmetic in Chrome, compare file bytes, interrupt a process, resize, reconnect and reread. |
| Three bridge cycles | Observe readiness, reject unexpected origins, retain a synthetic receipt and context, and inspect shutdown. |
| Native development build | Observe actual shell startup, listener readiness and shutdown before fallback cleanup. |
| Provider probes | Synthetic configuration and stub responses. No live inference. |

### Known limits

The restoration identified 15 findings. Six were resolved, eight partially resolved and one deferred. The inherited suite includes six negative outcomes in this restricted profile. Aggregate bridge and hardening checks lack unrestricted process visibility or an enabled worker. Application-layer, sync and drift checks depend on optional integrations. The surface sample rejects mock-only output. These results remain visible in the release receipt.

The desktop automation inventory could not select the restricted native WebView. Browser input and native process startup are separate results. Menu quit, login behavior, fresh-account installation, uncached desktop dependency recovery, multi-user access, prolonged workloads, live models and autonomous engineering remain unqualified.

See [reconstruction](RECOVERY.md) and [release notes](CHANGELOG.md).

### Phase I-B candidate protocol

The earlier evidence applies to rc.1. A separate commit-bound receipt is required for rc.2. Run both test files described in the README. Check the ordinary process-visible profile separately from the restricted one. Exercise the Finder preview, independent input and state recovery against the actual archive. Never infer an independent login from environment variables or claim promotion from these checks.
