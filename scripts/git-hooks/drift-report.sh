#!/usr/bin/env bash
# Fail-soft documentation drift report for post-commit/post-merge/post-checkout.
# Hooks report drift only and never write tracked files.
# scripts/install-git-hooks.mjs installs loaders that source this file.
REPO_ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$REPO_ROOT" || exit 0

DRIFT_SCRIPT="modules/wiki/detect-drift.ts"
REPORT_FILE=".drift-report.json"

log_info() { printf '\033[0;34m[KB-SYNC-HOOK] [INFO] %s\033[0m\n' "$*" >&2; }
log_warn() { printf '\033[0;33m[KB-SYNC-HOOK] [WARN] %s\033[0m\n' "$*" >&2; }

# Skip during rebase / merge / cherry-pick replay: regenerating files mid-replay
# collides with pending patches and breaks "git rebase --continue"/"--skip".
GIT_DIR_PATH="$(git rev-parse --git-dir 2>/dev/null || echo .git)"
if [ -d "$GIT_DIR_PATH/rebase-merge" ] || [ -d "$GIT_DIR_PATH/rebase-apply" ] ||    [ -f "$GIT_DIR_PATH/MERGE_HEAD" ] || [ -f "$GIT_DIR_PATH/CHERRY_PICK_HEAD" ]; then
  log_info "Rebase/merge/cherry-pick in progress. Skipping drift autoheal."
  exit 0
fi

# Fail-soft sync knowledge plane manifest to First Mate (WSL)
WSL_M_DIR="//wsl$/Ubuntu/home/box/first-mate/state"
LOCAL_M="$REPO_ROOT/state/knowledge-plane-notebooks.json"
if [ -f "$LOCAL_M" ] && [ -d "$WSL_M_DIR" ]; then
  cp -f "$LOCAL_M" "$WSL_M_DIR/knowledge-plane-notebooks.json" 2>/dev/null || true
fi

[ -f "$DRIFT_SCRIPT" ] || exit 0

log_info "Analyzing knowledge base for local documentation drift..."
if ! KB_SYNC_DRIFT_REPORT_ONLY=1 npx tsx "$DRIFT_SCRIPT" >/dev/null 2>&1; then
  log_warn "Drift detection analyzer exited with an error. Skipping check."
  exit 0
fi

if [ ! -f "$REPORT_FILE" ] || ! command -v node >/dev/null 2>&1; then
  exit 0
fi

STATUS=$(node -e "try { console.log(JSON.parse(require('fs').readFileSync('$REPORT_FILE', 'utf8')).status) } catch { console.log('UNKNOWN') }")
STALE_COUNT=$(node -e "try { console.log(JSON.parse(require('fs').readFileSync('$REPORT_FILE', 'utf8')).summary.stale_pages_count) } catch { console.log(0) }")

if [ "$STATUS" = "DRIFT_DETECTED" ]; then
  echo ""
  echo "========================================================================"
  echo "⚠️  [KB-SYNC] WARNING: LOCAL DOCUMENTATION DRIFT DETECTED!"
  echo "========================================================================"
  echo "Found ${STALE_COUNT} stale wiki page(s). Hooks do not write tracked files; to heal, run:"
  echo "  npm run wiki:autoheal"
  echo "========================================================================"
  echo ""
fi
