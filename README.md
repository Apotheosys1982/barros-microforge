# BARROS MicroForge

[![MicroForge v0.2.0-rc.2](docs/surface/release.svg)](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.2.0-rc.2) · [**Watch the public briefing**](https://microforge-video-briefing.netlify.app/) · [Mobile view](docs/surface/mobile.webp) · [Verification](docs/surface/BLACKBOX.json)

Explore the workstation briefing and its topic tray in either theme. The native operator console uses matching controls and keeps the terminal and approval paths intact.

![MicroForge public view](docs/surface/desktop.webp)

The public briefing has no shell or host controls. No new Finder, physical keyboard or installed WebView qualification.

[![Model-free workstation](docs/badges/hosting.svg)](BLACKBOX.md) [![Architecture](docs/badges/design.svg)](ARCHITECTURE.md) [![Recovery](docs/badges/restore.svg)](RECOVERY.md)

**A native macOS workstation for running a local application under operator control.** MicroForge brings an embedded terminal, worker requests, context and receipts together with an application manager. CognitionForge plans bounded operations. The operator approves each change. MicroForge checks the effect and records the outcome.

[What’s new](RELEASE-NOTES.md) · [Operator guide](OPERATOR-GUIDE.md) · [Installation](RECOVERY.md) · [Evidence](BLACKBOX.md) · [Security](SECURITY.md) · [Agent guide](AGENTS.md)

![Native MicroForge Applications workspace showing a verified Fieldnote start, health observation and actual CognitionForge procedure waves](docs/native.png)

## From console to cooperative workstation

Select **Applications** to inspect the installed release, service health and permitted actions. Propose **Start** and inspect the target before approving. Select **Stop → Reject** and check that the application remains healthy. Expand the trace to see the procedure graph. Health updates after actions and on request.

**Distribution boundary** — This evaluation release contains MicroForge source, integration adapters and a synthetic fixture. It excludes the proprietary CognitionForge and Fieldnote packages. The integrated workflow below requires [separate authorization and verified acquisition](PUBLICATION-BOUNDARIES.md). The original console and CLI remain available independently. Read the [evaluation license](LICENSE).

## A real hosted session

**Open** launches Fieldnote in a dedicated external Chrome profile. In this synthetic example, Fieldnote arranges courses under a credit limit and identifies its evidence. Its own executive handles academic work. MicroForge cannot dispatch academic tasks on the operator’s behalf.

![Hosted Fieldnote answering a fictional course-planning question with citations and a local-only disclosure](docs/hosted.png)

This build runs without live inference or online academic retrieval. The terminal retains the trusted operator’s OS authority. Use synthetic data on an isolated Apple silicon Mac. Independent-account installation, Intel support, enterprise isolation and live inference remain unqualified.

## Engineering references

- [Hosting contract](APPLICATION-HOSTING-CONTRACT.md) · [Platform executive](PLATFORM-EXECUTIVE-CONTRACT.md) · [Authorization](CAPABILITY-AUTHORIZATION.md)
- [Changelog](CHANGELOG.md) · [Recovery history](RESTORATION.md) · [22 engineering skill specifications](skills/catalog.json)
- [Original console briefing](https://microforge-video-briefing.netlify.app/) · [Notices](NOTICE.md)

Engineering direction by John P. Barros III. Implementation assistance by Codex.

## Public presentation

[Open MicroForge](https://microforge-video-briefing.netlify.app/) · [Install identity and release notes](presentation/RELEASE.md)

[![Public preview for MicroForge](presentation/files/barros-card-8bbc94dd39.jpg)](https://microforge-video-briefing.netlify.app/)
