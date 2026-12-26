# Recover the source preview

1. Retrieve the [tagged release](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.3). Save the source archive, receipt and checksums together. Compare the tag with a separately trusted commit reference.
2. From the download folder run `shasum -a 256 -c SHA256SUMS` against the named release assets. Extract into an empty protected folder. Preserve an existing working tree unchanged.
3. Follow the [model-free CLI checks](README.md#try-one-workflow). For the native path see [RESTORATION.md](RESTORATION.md). Review the pinned desktop lock and Electrobun installation requirements before any download. Use a clean dependency cache to repeat the installation test. The release includes no dependency or model binaries.
4. Verify both the process exit and structured result. Confirm the listener closes after a native shutdown. Keep the earlier checkout available until a fresh trial succeeds.

The public release contains source, synthetic starting state and documentation. It excludes installed applications, private Git history, secrets, operational records, local dependency archives and model weights. Restoring this tag reconstructs the public source. It does not restore personal accounts, old workspaces or production data.

## Check the named release assets

Download the four named files from the release into an empty folder. Use the attached MicroForge archive for this checksum list. GitHub also generates its own archives with different bytes. Obtain a trusted digest of SHA256SUMS separately. Inspect the archive before extracting it.

~~~sh
shasum -a 256 -c SHA256SUMS
tar -tzf MicroForge-v0.1.0-rc.3-source.tar.gz
~~~

After reviewing the paths, use a fresh destination. Run this before installing dependencies.

~~~sh
mkdir recovered && tar -xzf MicroForge-v0.1.0-rc.3-source.tar.gz -C recovered
python3 - <<'PY'
from pathlib import Path
import hashlib, json
root = Path('recovered/MicroForge-v0.1.0-rc.3')
inventory = json.loads(Path('SOURCE-INVENTORY.json').read_text())
receipt = json.loads(Path('BLACKBOX.json').read_text())
actual = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
          for p in root.rglob('*') if p.is_file()}
if actual != inventory['files'] or receipt['commit'] != inventory['commit']:
    raise SystemExit('Source verification failed')
print(inventory['commit'], len(actual), 'verified files')
PY
~~~

Compare the printed revision with the peeled rc.3 tag. The qualified parent is 0c002f2c4f53762d7138aa3297d98b00194677d2. The tagged release records its own documentation and manifest changes. The two dependency locks are unchanged.

## Candidate reversal

The [prior evaluation release](https://github.com/Apotheosys1982/barros-microforge/releases/tag/v0.1.0-rc.2) remains available. Use separate empty directories for each version. Compare both locks, source inventory and executable tree digests independently. Stop owned listeners before switching. Snapshot synthetic settings, receipts and context separately from the executable. Reject a failed candidate and restore all three groups from the validated snapshot. Check file bytes, execute fresh work and inspect the listener before cleanup. Never apply a test restore over a working installation.
