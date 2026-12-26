# MicroForge v0.1.0-rc.2 · Single-operator evaluation

This release focuses on the native single-operator workflow. It adds an opt-in Finder preview, short-lived single-use terminal connection tickets, scoped context and receipts, cancellable provider requests and clearer integration diagnostics.

Read [evaluation instructions](RESTORATION.md), [security limits](SECURITY.md), [test scope](BLACKBOX.md) and [recovery](RECOVERY.md). The [evaluation license](LICENSE) and [third-party notices](NOTICE.md) are unchanged. No models or account data are included. The candidate confers no organizational access, deployment or production approval. Final acceptance requires the separate qualification receipt for this revision.

The native terminal now allocates one shell at first connection and keeps its status on remount. Use the named source archive with SHA256SUMS, inspect the license, and follow RESTORATION.md in a fresh location. This distribution requires local build tools. Do not replace an installed console. The release tag distinguishes this build from rc.1.

The desktop wrapper can return zero after startup failure. Require a working window, matching bridge, real terminal output and clean shutdown. Disabled providers do not count as successful integrations. A separate macOS account, Intel, live inference, delegated work and enterprise deployment remain outside this evaluation.
