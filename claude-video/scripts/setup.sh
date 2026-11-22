#!/usr/bin/env bash
# Checks the tools the video pipeline needs and installs the npm deps. Safe to re-run (used by the plugin commands).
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
[ -f .env ] || { cp .env.example .env; echo "• created .env from .env.example"; }
for k in ELEVENLABS_API_KEY ELEVENLABS_VOICE_ID; do
  grep -q "^$k=." .env || echo "• $k is empty in .env (needed for pnpm tts / pnpm sfx)"
done
echo "✔ ready: $(pwd)"
