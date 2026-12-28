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
  const plan = planTests({
    files,
    readFile: (file) => fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'),
    commands: readCiCommands(REPO_ROOT),
    quarantine,
    windowsOnly: args.includes('--windows-only'),
  });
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
