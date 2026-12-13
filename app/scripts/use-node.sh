# Sourced by the launchers and scripts/test-prod.sh: use the Codex runtime's Node when it is installed, otherwise the node on PATH.
BUNDLED_NODE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
if [ -x "$BUNDLED_NODE/node" ]; then export PATH="$BUNDLED_NODE:$PATH"; fi
case "$(node --version 2>/dev/null)" in
  v24.*) ;;
  *) echo "Note: running Node $(node --version 2>/dev/null || echo '(not found)') from $(command -v node || echo 'nowhere'); the app is tested on Node 24 (.node-version)." ;;
esac
