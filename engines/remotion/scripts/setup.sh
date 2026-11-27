#!/usr/bin/env bash
# Checks the tools the video pipeline needs and installs the npm deps. Safe to re-run.
set -u
cd "$(dirname "$0")/.."
fail=0
need() { command -v "$1" >/dev/null || { echo "✘ $1 not found ($2)"; fail=1; }; }
need node "brew install node"
need pnpm "corepack enable, or npm i -g pnpm"
need ffmpeg "brew install ffmpeg"
need ffprobe "brew install ffmpeg"
[ "$fail" = 0 ] || exit 1
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || { echo "✘ node $(node -v) is too old, need 20+"; exit 1; }
pnpm install --frozen-lockfile --reporter=silent || exit 1
echo "✔ ready: $(pwd)"
