# Phase I verification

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
