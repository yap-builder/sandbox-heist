#!/usr/bin/env bash
# Start (or restart) the Quarantine Arena server on port 3847 (override with PORT).
# Pass OPENROUTER_API_KEY in the environment to enable real OpenClaw agent runs:
#   OPENROUTER_API_KEY=... scripts/start-server.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3847}"
cd "$ROOT"
mkdir -p logs run
pkill -f "node server/index.mjs" 2>/dev/null || true
sleep 0.5
PORT="$PORT" setsid nohup node server/index.mjs > logs/server.log 2>&1 < /dev/null &
echo $! > run/server.pid
for i in $(seq 1 20); do curl -s "http://127.0.0.1:$PORT/api/status" >/dev/null && break; sleep 0.5; done
echo "Quarantine Arena: http://127.0.0.1:$PORT (pid $(cat run/server.pid))"
