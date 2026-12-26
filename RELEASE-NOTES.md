# What’s new in MicroForge v0.1.0-rc.3

Prospective evaluation candidate. The public release remains rc.2.

- Selecting Terminal now starts the connection immediately, even when the WebView pauses animation frames.
- The status waits for confirmation of a running shell. Reopening Terminal restores its selected process and buffered output before layout work.
- Reconnecting uses a fresh ticket and checks the session list before allocating a shell. A missing prior session is reported. Use New to explicitly start a replacement.

Open Terminal, perform a calculation, switch to Current chat, return and compare the selected process. Minimize and restore the window, then repeat. Use the isolated model-free preview in [RESTORATION.md](RESTORATION.md). Never replace the installed application during evaluation.

See [BLACKBOX.md](BLACKBOX.md) for verification boundaries. Qualification requires a separate receipt tied to the candidate commit. This is a local candidate with no promotion, deployment, live model or application hosting claim.
