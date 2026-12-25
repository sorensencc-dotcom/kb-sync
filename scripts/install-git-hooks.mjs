import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

let gitDir;
try {
  gitDir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repoRoot, encoding: 'utf8', windowsHide: true }).trim();
} catch {
  process.exit(0);
}

const hooksDir = path.resolve(repoRoot, gitDir, 'hooks');
fs.mkdirSync(hooksDir, { recursive: true });

const hookPath = path.join(hooksDir, 'pre-commit');

// kb-sync already ships scripts/wiki-validate-precommit.sh, which itself runs
// scripts/secret-scan-hook.sh as its Step 0. Rather than clobber that chain, this hook runs both the
// existing wiki-validation script AND the new Node-based secret scanner --
// both must pass.
const wikiPrecommit = path.relative(repoRoot, path.join(repoRoot, 'scripts', 'wiki-validate-precommit.sh')).split(path.sep).join('/');
const secretScan = path.relative(repoRoot, path.join(here, 'secret-scan.mjs')).split(path.sep).join('/');

const hookBody = `#!/bin/sh
# Installed by scripts/install-git-hooks.mjs
# Chains the existing wiki-validation hook (which includes
# scripts/secret-scan-hook.sh) with the new Node secret scanner.
if [ -f "${wikiPrecommit}" ]; then
  bash "${wikiPrecommit}" || exit 1
fi

node "${secretScan}" || exit 1
`;

fs.writeFileSync(hookPath, hookBody, { mode: 0o755 });

const driftHookBody = `#!/usr/bin/env bash
# Installed by scripts/install-git-hooks.mjs. Put no logic here: this copy is not
# updated when the repo changes, so it only loads the tracked script.
DRIFT_HOOK="$(git rev-parse --show-toplevel 2>/dev/null)/scripts/git-hooks/drift-report.sh"
[ -f "$DRIFT_HOOK" ] || exit 0
. "$DRIFT_HOOK"
`;

for (const name of ['post-commit', 'post-merge', 'post-checkout']) {
  fs.writeFileSync(path.join(hooksDir, name), driftHookBody, { mode: 0o755 });
}

console.log('Installed pre-commit secret-scan hook and post-commit/post-merge/post-checkout wiki drift report hooks.');
