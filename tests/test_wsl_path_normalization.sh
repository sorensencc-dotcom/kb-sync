#!/usr/bin/env bash
# Each ingest script carries its own Windows-to-WSL path converter. This runs all of them
# against one table, with the WSL check faked so the result does not depend on the host.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAILED=0

check() {
  local actual
  actual="$("$FN" "$1")"
  if [ "$actual" != "$2" ]; then
    echo "FAIL $SCRIPT (wsl=$WSL): $1 gave $actual, expected $2" >&2
    FAILED=1
  fi
}

grep() { [ "$WSL" = 1 ]; }

for entry in \
  "convert_to_wsl_path modules/obsidian/ingest-obsidian.sh" \
  "normalize_path modules/obsidian/ingest-wiki.sh" \
  "convert_to_wsl_path modules/artifact-generator/generate.sh"; do
  FN="${entry%% *}"
  SCRIPT="${entry#* }"
  source_text="$(sed -n "/^${FN}() {/,/^}/p" "$REPO_ROOT/$SCRIPT")"
  if [ -z "$source_text" ]; then
    echo "FAIL $SCRIPT no longer defines $FN" >&2
    exit 1
  fi
  eval "$source_text"

  WSL=1
  check 'C:\Users\test\repo' '/mnt/c/Users/test/repo'
  check 'C:/Users/test/repo' '/mnt/c/Users/test/repo'
  check 'd:\projects' '/mnt/d/projects'
  check 'Z:\network\share' '/mnt/z/network/share'
  check 'D:\path\to/mixed\separators' '/mnt/d/path/to/mixed/separators'
  check '/mnt/c/Users/test' '/mnt/c/Users/test'
  check '/home/user/repo' '/home/user/repo'
  check './staging/output' './staging/output'

  # Drive Q is not mounted, so nothing outside WSL may invent a /mnt path for it.
  WSL=0
  check 'Q:\projects\repo' 'Q:/projects/repo'
  check '/home/user/repo' '/home/user/repo'
  check './staging/output' './staging/output'
done

[ "$FAILED" = 0 ] && echo "path converters: all cases passed"
exit "$FAILED"
