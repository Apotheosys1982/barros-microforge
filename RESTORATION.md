# MicroForge Phase I · private restoration candidate

Use a protected disposable profile on macOS arm64. This source retains selected historical notes. Those reports predate this candidate. No installer, service migration, app replacement or publication is requested.

## Independent start

Use a new checkout of the reviewed revision with no parent node_modules. Node 20+ is declared. Phase I used Node 26, Bun 1.3.14, Apple Silicon and the native macOS toolchain. Verify the independent archive checksum before extracting it. For evaluation use a new local account, an authorized project directory, a free loopback port and a recent terminal.

~~~sh
export MICROFORGE_MODEL_FREE=1
export MICROFORGE_STRICT_PORT=1
export MICROFORGE_PROJECT_ROOT="$PWD"
export MICROFORGE_NODE_PATH="$(command -v node)"
export MICROFORGE_BRIDGE_PORT=38731
npm ci --ignore-scripts --no-audit --no-fund
node tools/verify-source.mjs
node src/index.js app-layer:validate
node src/index.js app-layer:health
node src/index.js terminal:smoke
~~~

For desktop evaluation, restore trusted compatible desktop dependencies under desktop-electrobun/node_modules or separately review and install desktop-electrobun/bun.lock using Bun in that folder. The cached desktop dependency path and a clean cold desktop installation are separate qualifications. The source verifier checks local package presence and recorded inputs. It cannot establish external trust by itself.

~~~sh
node tools/verify-source.mjs --desktop
node src/desktop-runner.js build
desktop-electrobun/build/dev-macos-arm64/MicroForge-dev.app/Contents/MacOS/launcher
~~~

A direct native start owns a bridge it creates. A reused bridge belongs to its original owner. Quit the candidate and verify children and listener closure. Avoid historical install, Finder-test, sync-apply and service-management commands in qualification. Use the CLI and HTTP ready response to distinguish an operating bridge from restricted process diagnostics. Do not turn an unavailable process list into a passing process inspection.

## Operator boundaries

- The default terminal root is the project. MICROFORGE_TERMINAL_ROOT can designate a different authorized directory. Initial path checks and a limited inherited environment reduce mistakes. A trusted interactive shell retains the OS user's privileges after launch.
- Registry project resources resolve locally. Optional workspace references use MICROFORGE_WORKSPACE or the enclosing directory. Generated caches and results need not exist on the first run. A missing required binding is a failure.
- The operator may explicitly configure LOCAL_MICRO_WORKER_ENV_FILE for an authorized provider profile. The public profile omits legacy document discovery. Model-free mode disables routed live workers. It does not make every legacy diagnostic or separate administrative script a network sandbox. Use network isolation for controlled evaluation. Never enable live workers or cloud execution without permission.
- The agent workflow is a demonstration. Worker inventory, Pi sync, optional compiler flows and real inference require separate evidence. No model controls a terminal. Local requests still assume a trusted single-user host.
- Read skills/catalog.json for ten restoration procedures. They are specifications. See BLACKBOX.md and the separately published test receipt. No candidate-generated receipt can authorize deployment.
