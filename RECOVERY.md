## Recover the Surface edition v0.2.0-rc.2

Check out tag `v0.2.0-rc.2` in a separate clone of [the repository](https://github.com/Apotheosys1982/barros-microforge). Compare the tracked file hashes with the release inventory before following the installation guide. The release delta bundle needs public parent `d4becfcbdafbd09f2cba81e13c39a654cdbfaa73`. Verify with `git bundle verify` inside a clone containing the parent. Keep previous releases and personal state separate. The public briefing has no shell or host controls. No new Finder, physical keyboard or installed WebView qualification.

# Recover v0.2.0-rc.1

Use a fresh short private directory on macOS arm64. The measured environment used Node 26 and npm 11 in /opt/homebrew/bin, Bun 1.3.14, Git, Python 3, zsh and installed Google Chrome. No installer or background service is required.

## Verify the public source

Download all four [release assets](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.2.0-rc.1) into an empty directory. Compare the published commit against the annotated tag and retain the checksums independently.

~~~sh
shasum -a 256 -c SHA256SUMS
tar xzf MicroForge-v0.2.0-rc.1-source.tar.gz
cd MicroForge-v0.2.0-rc.1
export MICROFORGE_MODEL_FREE=1 MICROFORGE_STRICT_PORT=1
npm ci --ignore-scripts --no-audit --no-fund
node tools/verify-source.mjs
node src/index.js app-layer:validate
node tools/operator-contracts.mjs
node tools/phase-ib.mjs
node tools/terminal-lifecycle.mjs
node src/index.js terminal:smoke
~~~

The console checks work independently. Verify structured results as well as exit codes. Use the file map in SOURCE-INVENTORY.json to check individual source hashes.

## Authorized integrated build

Only proceed with [separate component permission](PUBLICATION-BOUNDARIES.md). Restore trusted matching desktop dependencies or review the frozen Bun install below. Electrobun may acquire additional native tooling on a cold build. The evaluated build used verified native caches.

~~~sh
(cd desktop-electrobun && bun install --frozen-lockfile --ignore-scripts)
node platform/acquire.mjs --authorized
npm ci --prefix platform --ignore-scripts --no-audit --no-fund
node platform/provision.mjs
node tools/verify-source.mjs --desktop
node tools/prepare-preview.mjs
~~~

Acquisition verifies the upstream runtime archive against SHA-256 80d533007499c367922096d81ab5a9788cf3869e12efadbdb77c06506b56bfa2. Provisioning downloads the approved Fieldnote bundle, checks it and primes the npm cache. Keep the resulting app in its build directory. Use [the operator guide](OPERATOR-GUIDE.md). The dev preview is unsigned and unnotarized. Follow normal macOS policy.

## Recovery scope

After Quit, verify listener closure independently. Preserve runtime/hosting privately as a unit, including supply, profile, slots, state and receipts. Retain the trusted dependency trees, platform/vendor and the source inventory separately. For an offline rebuild, restore verified matching inputs in a clean export and skip network acquisition. Recheck startup, saved state and health. If a stale owner marker remains, verify process, listener and profile ownership independently before clearing it. Never overwrite a working installation.

[rc.3](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.3) remains independently retrievable. Restoring source alone cannot recover private state. Keep compatible state snapshots and software versions together. Cross-account operation, enterprise rollback and complete cold-machine recovery remain unqualified.
