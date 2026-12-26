#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="${0:A:h}"
"$SCRIPT_DIR/microforge-launch.sh"

echo
echo "MicroForge Launcher finished. You can close this window."
