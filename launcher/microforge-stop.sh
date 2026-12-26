#!/bin/zsh
set -euo pipefail

PROJECT_ROOT="${0:A:h:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

cd "$PROJECT_ROOT"
exec node src/launcher.js stop "$@"
