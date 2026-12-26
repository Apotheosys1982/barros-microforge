# What’s new in MicroForge v0.1.0-rc.3

- **Terminal starts independently of screen updates.** Selecting it initiates the connection even when the WebView delays painting.
- **Connected means a running shell has been acknowledged.** Input stays disabled while the session is starting or attaching.
- **Returning to Terminal restores the selected shell and output.** Reconnection checks the existing sessions before creating another shell.

## Try it

Follow the [model-free evaluation guide](https://github.com/Apotheosys1982/barros-microforge/blob/v0.1.0-rc.3/RESTORATION.md). Open Terminal in the Finder preview. Calculate a new value, save it in a fresh file and check it independently. Switch to Current chat and back, then minimize and restore. Compare the selected process ID and use the application menu to quit.

## Evidence and limits

The [qualified parent](https://github.com/Apotheosys1982/barros-microforge/commit/0c002f2c4f53762d7138aa3297d98b00194677d2) completed ten consecutive Finder cycles with correct disk results and clean shutdown. The release adds documentation, badges and integrity metadata. See [BLACKBOX](https://github.com/Apotheosys1982/barros-microforge/blob/v0.1.0-rc.3/BLACKBOX.md) for the separate native, protocol and controller checks.

This is an unsigned source evaluation for a trusted single operator on Apple silicon. The terminal inherits the operator’s OS authority. Focus and capture retries were needed during testing. An earlier smoke timeout remains unexplained. Independent macOS login, Intel, live inference and enterprise deployment remain unqualified.

## Downloads and verification

Use MicroForge-v0.1.0-rc.3-source.tar.gz, SOURCE-INVENTORY.json, BLACKBOX.json and SHA256SUMS. Run `shasum -a 256 -c SHA256SUMS` in the download directory. Follow the [recovery procedure](https://github.com/Apotheosys1982/barros-microforge/blob/v0.1.0-rc.3/RECOVERY.md) to verify extracted files. No dependency cache or model weights are bundled.

BARROS · John P. Barros III · [Evaluation license](https://github.com/Apotheosys1982/barros-microforge/blob/v0.1.0-rc.3/LICENSE) · [Third-party notices](https://github.com/Apotheosys1982/barros-microforge/blob/v0.1.0-rc.3/NOTICE.md)
