#!/usr/bin/env bash
# Runs the browser tests against a production build, never against the dev server or a real app (5173, 5180).
# It builds into a scratch folder, serves it on 5190 (or AUDIT_PORT) with a scratch sync folder, runs Playwright (playwright.audit.config.ts) and stops the server.
# Pass Playwright's own arguments after it: bash scripts/test-prod.sh --project=chromium library.spec
# Results go to test-results/audit and test-results/audit-results.json.
cd "$(dirname "$0")/.." || exit 1
. scripts/use-node.sh
PORT="${AUDIT_PORT:-5190}"   # parallel runs (agents in their own worktrees) each pass their own
if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $PORT is busy: stop what is using it first."; exit 1; fi
SCRATCH="$(mktemp -d)"
SERVER=""
trap '[ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null; rm -rf "$SCRATCH"' EXIT
node node_modules/vite/bin/vite.js build --outDir "$SCRATCH/dist" --emptyOutDir > "$SCRATCH/build.log" 2>&1 || { tail -20 "$SCRATCH/build.log"; exit 1; }
GRE_SYNC_DIR="$SCRATCH/sync" node node_modules/vite/bin/vite.js preview --outDir "$SCRATCH/dist" --host 127.0.0.1 --port $PORT --strictPort > "$SCRATCH/preview.log" 2>&1 &
SERVER=$!
until curl -s -o /dev/null "http://127.0.0.1:$PORT/"; do sleep 0.5; done
AUDIT_PORT=$PORT GRE_SYNC_DIR="$SCRATCH/sync" node node_modules/@playwright/test/cli.js test --config playwright.audit.config.ts "$@"
