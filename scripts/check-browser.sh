#!/usr/bin/env bash
set -eu
for file in test/browser.py test/roles.py test/community.py test/mobile.py test/workspace.py test/operations.py; do
  DB=:memory: PORT=3001 node server.mjs &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  sleep 0.3
  kill -0 "$pid"
  python "$file"
  kill "$pid"
  wait "$pid" || true
  trap - EXIT
done
