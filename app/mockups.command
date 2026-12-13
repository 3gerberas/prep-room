#!/bin/bash
# Opens the design mockups (app/mockups/) in the browser. Runs on port 5181 (or GRE_MOCKUPS_PORT), so the app on 5180 can stay open.
set -e
PORT="${GRE_MOCKUPS_PORT:-5181}"
cd "$(dirname "$0")"
. scripts/use-node.sh
if [ ! -d node_modules ]; then
  npm install --cache .npm-cache
fi
echo "Mockups: http://127.0.0.1:$PORT/mockups/  (press Control-C to stop)"
(sleep 2 && open "http://127.0.0.1:$PORT/mockups/") &
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort
