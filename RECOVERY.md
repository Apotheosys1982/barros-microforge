# Recover the source preview

1. Retrieve the [tagged release](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.2). Save the source archive, receipt and checksums together. Compare the tag with a separately trusted commit reference.
2. From the download folder run `shasum -a 256 -c SHA256SUMS` against the named release assets. Extract into an empty protected folder. Preserve an existing working tree unchanged.
3. Follow the [model-free CLI checks](README.md#try-one-workflow). For the native path see [RESTORATION.md](RESTORATION.md). Review the pinned desktop lock and Electrobun installation requirements before any download. Use a clean dependency cache to repeat the installation test. The release includes no dependency or model binaries.
4. Verify both the process exit and structured result. Confirm the listener closes after a native shutdown. Keep the earlier checkout available until a fresh trial succeeds.

The public release contains source, synthetic starting state and documentation. It excludes installed applications, private Git history, secrets, operational records, local dependency archives and model weights. Restoring this tag reconstructs the public source. It does not restore personal accounts, old workspaces or production data.

### Candidate reversal

The [prior evaluation release](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.1) remains available. Use separate empty directories for each version. Compare both locks, source inventory and executable tree digests independently. Stop owned listeners before switching. Snapshot synthetic settings, receipts and context separately from the executable. Reject a failed candidate and restore all three groups from the validated snapshot. Check file bytes, execute fresh work and inspect the listener before cleanup. Never apply a test restore over a working installation.
