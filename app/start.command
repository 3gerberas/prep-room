#!/bin/bash
set -e
cd "$(dirname "$0")"
. scripts/use-node.sh
node --version
if [ ! -d node_modules ]; then
  npm install --cache .npm-cache
fi
npm run dev
