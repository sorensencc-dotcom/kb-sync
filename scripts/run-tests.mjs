#!/usr/bin/env node
/**
 * Runs every test file that no other CI command names, so a new test needs no wiring.
 * tests/quarantine.json lists the exceptions: `quarantined` files never run, and
 * `windowsOnly` files run only with --windows-only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import { resolveBashExecutable } from '../modules/notebooklm/lib/bash-resolver.mjs';
import { QUARANTINE_PATH, isTestFile, readCiCommands, listRepoFiles } from './lint-ratchet.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FULL_RUN_PATHS = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vitest.config.ts',
  'scripts/run-tests.mjs',
  'scripts/lint-ratchet.mjs',
  'tests/quarantine.json',
]);
const FULL_RUN_PREFIXES = ['.github/workflows/', 'configs/', 'schemas/', 'core/'];

function normalizePosix(file) {
  return file.replaceAll('\\', '/').replace(/^\.\//, '');
}

function isGlobalInput(file) {
  const norm = normalizePosix(file);
  return FULL_RUN_PATHS.has(norm) || FULL_RUN_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

function extractLocalImports(fromFile, content) {
  const dir = path.posix.dirname(normalizePosix(fromFile));
  const imports = new Set();
  for (const match of content.matchAll(/(?:from|import|require)\s*\(?['"](\.[^'"]+)['"]/g)) {
    const raw = path.posix.normalize(path.posix.join(dir, match[1]));
    imports.add(raw);
    for (const ext of ['.mjs', '.js', '.ts', '.mts', '.cjs']) {
      if (!path.posix.extname(raw)) imports.add(`${raw}${ext}`);
    }
  }
  return imports;
}

/**
 * Deterministically narrows a discovered test plan from a list of changed files.
 * Falls back to the full plan whenever global config/core inputs change or diff info is missing.
 */
export function selectChangedTests({ plan, changedFiles, readFile }) {
  const allPlanned = [...plan.node, ...plan.vitest, ...plan.bash, ...plan.pwsh];
  if (!Array.isArray(changedFiles)) {
    return { plan, mode: 'full', reason: 'diff-unavailable', selected: allPlanned.length, total: allPlanned.length };
  }
  const normalized = changedFiles.map(normalizePosix).filter(Boolean);
  if (normalized.length === 0) {
    return { plan: { node: [], vitest: [], bash: [], pwsh: [] }, mode: 'changed', reason: 'no-changed-files', selected: 0, total: allPlanned.length };
  }
  const globalTrigger = normalized.find(isGlobalInput);
  if (globalTrigger) {
    return { plan, mode: 'full', reason: `global-input:${globalTrigger}`, selected: allPlanned.length, total: allPlanned.length };
  }

  const changedSet = new Set(normalized);
  const changedBasenames = [...new Set(normalized.map((file) => path.posix.basename(file)))].filter((name) => name.length > 4);
  const fileCache = new Map();
  const safeRead = (file) => {
    if (!fileCache.has(file)) {
      try {
        fileCache.set(file, readFile(file));
      } catch {
        fileCache.set(file, '');
      }
    }
    return fileCache.get(file);
  };

  // Follow up to 3 hops of local imports from each test to catch helper/module changes.
  const isAffected = (testFile) => {
    const normTest = normalizePosix(testFile);
    if (changedSet.has(normTest)) return true;
    const content = safeRead(testFile);
    if (normalized.some((f) => content.includes(f))) return true;
    if (changedBasenames.some((name) => content.includes(name))) return true;

    const visited = new Set([normTest]);
    let frontier = [...extractLocalImports(normTest, content)];
    for (let depth = 0; depth < 3 && frontier.length > 0; depth++) {
      const next = [];
      for (const candidate of frontier) {
        if (visited.has(candidate)) continue;
        visited.add(candidate);
        if (changedSet.has(candidate)) return true;
        const depContent = safeRead(candidate);
        if (!depContent) continue;
        if (normalized.some((f) => depContent.includes(f))) return true;
        for (const imported of extractLocalImports(candidate, depContent)) {
          if (!visited.has(imported)) next.push(imported);
        }
      }
      frontier = next;
    }
    return false;
  };

  const narrowed = {
    node: plan.node.filter(isAffected),
    vitest: plan.vitest.filter(isAffected),
    bash: plan.bash.filter(isAffected),
    pwsh: plan.pwsh.filter(isAffected),
  };
  const selected = narrowed.node.length + narrowed.vitest.length + narrowed.bash.length + narrowed.pwsh.length;
  return { plan: narrowed, mode: 'changed', reason: 'matched-diff', selected, total: allPlanned.length };
}

function readChangedFiles(repoRoot, baseRef) {
  const args = ['diff', '--name-only', '--diff-filter=ACDMR', baseRef ? `${baseRef}...HEAD` : 'HEAD'];
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
  if (result.status !== 0) return null;
  return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function runnerFor(file, content) {
  if (file.endsWith('.sh')) return 'bash';
  if (file.endsWith('.ps1')) return 'pwsh';
  if (/from\s+['"]vitest['"]/.test(content)) return 'vitest';
  // vitest.config.ts turns globals on, so a file may use describe() without an import.
  return /^describe\(/m.test(content) && !/from\s+['"]node:test['"]/.test(content) ? 'vitest' : 'node';
}

/** Groups the files this run owns by the program that runs them. */
export function planTests({ files, readFile, commands, quarantine, windowsOnly = false }) {
  const plan = { node: [], vitest: [], bash: [], pwsh: [] };
  const windowsFiles = quarantine.windowsOnly ?? {};
  for (const file of files.filter(isTestFile)) {
    const owned = windowsOnly
      ? file in windowsFiles
      : !(file in windowsFiles) && !(file in (quarantine.quarantined ?? {})) && !commands.includes(file);
    if (owned) plan[runnerFor(file, readFile(file))].push(file);
  }
  return plan;
}

export function checkQuarantine(quarantine, files) {
  return Object.values(quarantine).flatMap((group) => Object.entries(group).flatMap(([file, reason]) => {
    if (!files.includes(file)) return [`${QUARANTINE_PATH}: ${file} does not exist. Delete the entry.`];
    if (!String(reason).trim()) return [`${QUARANTINE_PATH}: ${file} needs a reason.`];
    return [];
  }));
}

function commandsFor(plan) {
  const node = process.execPath;
  const each = (cmd, args, files) => files.map((file) => [cmd, [...args, file]]);
  return [
    ...(plan.node.length ? [[node, ['--import', 'tsx', '--test', '--test-timeout=120000', ...plan.node]]] : []),
    ...(plan.vitest.length ? [[node, [path.join('node_modules', 'vitest', 'vitest.mjs'), 'run', ...plan.vitest]]] : []),
    ...(plan.bash.length ? each(resolveBashExecutable(), [], plan.bash) : []),
    ...each('pwsh', ['-NoProfile', '-NonInteractive', '-File'], plan.pwsh),
  ];
}

function worktreeState(repoRoot) {
  return spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: repoRoot, encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }).stdout;
}

function main(args) {
  const files = listRepoFiles(REPO_ROOT);
  const quarantine = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, QUARANTINE_PATH), 'utf8'));
  const problems = checkQuarantine(quarantine, files);
  const readFile = (file) => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
  let plan = planTests({
    files,
    readFile,
    commands: readCiCommands(REPO_ROOT),
    quarantine,
    windowsOnly: args.includes('--windows-only'),
  });
  const baseArg = args.find((arg) => arg.startsWith('--base='));
  if (args.includes('--changed') && !args.includes('--windows-only')) {
    if (process.env.KB_SYNC_CI_SELECTION === 'full') {
      console.log('[run-tests] selection=full (reason: KB_SYNC_CI_SELECTION=full)');
    } else {
      const changedFiles = readChangedFiles(REPO_ROOT, baseArg ? baseArg.slice('--base='.length) : '');
      const selection = selectChangedTests({ plan, changedFiles, readFile });
      plan = selection.plan;
      console.log(`[run-tests] selection=${selection.mode} ${selection.selected}/${selection.total} file(s) (reason: ${selection.reason})`);
    }
  }
  if (args.includes('--list')) {
    console.log(JSON.stringify(plan, null, 2));
    return problems.length ? 1 : 0;
  }

  const before = worktreeState(REPO_ROOT);
  for (const [cmd, cmdArgs] of commandsFor(plan)) {
    const result = spawnSync(cmd, cmdArgs, { cwd: REPO_ROOT, stdio: 'inherit', windowsHide: true });
    if (result.status !== 0) problems.push(`${cmd} ${cmdArgs.slice(0, 6).join(' ')}: ${result.error?.message ?? `exit ${result.status ?? result.signal}`}`);
  }
  const after = worktreeState(REPO_ROOT);
  if (after !== before) problems.push(`Tests changed files in the repo. Point them at a temp directory.\n${after}`);

  for (const problem of problems) console.error(`[run-tests] ${problem}`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exit(main(process.argv.slice(2)));
}
