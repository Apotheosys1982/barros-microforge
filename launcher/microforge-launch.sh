#!/bin/zsh
set -euo pipefail

PROJECT_ROOT="${0:A:h:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
export CLOUD_COMPLETION_ALLOW="${CLOUD_COMPLETION_ALLOW:-0}"
export GEMMA4_SURFACE_ENABLE_LIVE="${GEMMA4_SURFACE_ENABLE_LIVE:-false}"
export GEMMA4_SURFACE_KEEP_ALIVE="${GEMMA4_SURFACE_KEEP_ALIVE:-30m}"
export ORNITH_ENABLE_LIVE="${ORNITH_ENABLE_LIVE:-false}"
export ORNITH_ALLOW_HEAVY="${ORNITH_ALLOW_HEAVY:-0}"

cd "$PROJECT_ROOT"
node tools/verify-source.mjs --desktop
exec node src/launcher.js open "$@"
