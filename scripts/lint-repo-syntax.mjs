#!/usr/bin/env node
/**
 * Validates syntax for non-JS/TS repo assets that CI previously missed:
 *   - YAML files (workflows, configs)
 *   - JSON files
 *   - Shell scripts (bash -n, and shellcheck -S error when installed)
 *   - PowerShell scripts (PS parser AST check when pwsh is installed)
 *   - package.json script file targets
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import { resolveBashExecutable } from '../modules/notebooklm/lib/bash-resolver.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', '_ds', '.nlm_pack', '.obsidian', 'dist', 'build']);

function walkRepoFiles(repoRoot) {
  const out = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push(path.relative(repoRoot, full).replaceAll('\\', '/'));
    }
  }
  walk(repoRoot);
  return out;
}

function hasCommand(cmd, args = ['--version']) {
  try {
    execFileSync(cmd, args, { stdio: 'ignore', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
    return true;
  } catch {
    return false;
  }
}

export function checkYamlFiles(repoRoot, files) {
  const errors = [];
  for (const rel of files) {
    if (!/\.ya?ml$/i.test(rel)) continue;
    try {
      yaml.load(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
    } catch (err) {
      errors.push(`[LINT_YAML_SYNTAX] ${rel}: ${err.message.split('\n')[0]}`);
    }
  }
  return errors;
}

export function checkJsonFiles(repoRoot, files) {
  const errors = [];
  for (const rel of files) {
    if (!/\.json$/i.test(rel)) continue;
    try {
      JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8').replace(/^\uFEFF/, ''));
    } catch (err) {
      errors.push(`[LINT_JSON_SYNTAX] ${rel}: ${err.message}`);
    }
  }
  return errors;
}

export function checkPackageScriptTargets(repoRoot) {
  const pkgPath = path.join(repoRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const errors = [];
  const pattern = /(?:^|&&\s*)(?:node|bash|npx\s+tsx|tsx)\s+(?:--[^\s]+\s+)*([A-Za-z0-9_./-]+\.(?:mjs|js|ts|sh))|-File\s+([A-Za-z0-9_./-]+\.ps1)/g;

  for (const [name, cmd] of Object.entries(pkg.scripts || {})) {
    if (typeof cmd !== 'string') continue;
    for (const match of cmd.matchAll(pattern)) {
      const target = match[1] || match[2];
      if (!target || target.startsWith('../') || target.startsWith('./') === false && target.includes('*')) continue;
      if (target.startsWith('../')) continue;
      if (!fs.existsSync(path.join(repoRoot, target))) {
        errors.push(`[LINT_PKG_TARGET] package.json scripts.${name}: target '${target}' does not exist.`);
      }
    }
  }
  return errors;
}

export function checkShellFiles(repoRoot, files) {
  const shFiles = files.filter((f) => f.endsWith('.sh') && !f.startsWith('tests/fixtures/'));
  if (shFiles.length === 0) return [];
  const errors = [];
  let bashExe = null;
  try { bashExe = resolveBashExecutable(); } catch {}
  const haveBash = Boolean(bashExe && hasCommand(bashExe));
  const haveShellcheck = hasCommand('shellcheck');
  for (const rel of shFiles) {
    if (haveBash) {
      try {
        execFileSync(bashExe, ['-n', rel], { cwd: repoRoot, stdio: 'pipe', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
      } catch (err) {
        const msg = (err.stderr?.toString() || err.message).trim().split('\n')[0];
        errors.push(`[LINT_SHELL_SYNTAX] ${rel}: ${msg}`);
      }
    }
    if (haveShellcheck) {
      try {
        execFileSync('shellcheck', ['-S', 'error', rel], { cwd: repoRoot, stdio: 'pipe', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
      } catch (err) {
        const msg = (err.stdout?.toString() || err.stderr?.toString() || err.message).trim().split('\n')[0];
        errors.push(`[LINT_SHELLCHECK] ${rel}: ${msg}`);
      }
    }
  }
  return errors;
}

export function checkPowershellFiles(repoRoot, files) {
  const ps1Files = files.filter((f) => f.endsWith('.ps1'));
  if (ps1Files.length === 0 || !hasCommand('pwsh', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'])) return [];
  const script = `
$errors = @()
foreach ($f in $input) {
  $t = $null; $e = $null
  [System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$t, [ref]$e) | Out-Null
  foreach ($err in $e) {
    $errors += "$($f):$($err.Extent.StartLineNumber): $($err.Message)"
  }
}
$errors | ForEach-Object { Write-Output $_ }
if ($errors.Count -gt 0) { exit 1 }
`;
  try {
    execFileSync('pwsh', ['-NoProfile', '-Command', script], {
      input: ps1Files.map((f) => path.join(repoRoot, f)).join('\n'),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      maxBuffer: CLI_MAX_BUFFER,
    });
    return [];
  } catch (err) {
    const out = (err.stdout?.toString() || err.stderr?.toString() || err.message).trim();
    return out.split(/\r?\n/).filter(Boolean).map((line) => `[LINT_PS1_SYNTAX] ${line}`);
  }
}

export function checkTaskWrapperInvariants(repoRoot, files) {
  const errors = [];
  for (const rel of files) {
    if (!/^scripts\/schedule-task-wrapper-.*\.ps1$/i.test(rel)) continue;
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    if (!/\[CmdletBinding\(\)\]/i.test(text) || !/\btry\s*\{/i.test(text) || !/\bcatch\s*\{/i.test(text)) {
      errors.push(`[LINT_PS1_WRAPPER] ${rel}: Scheduled task wrappers must declare [CmdletBinding()] and wrap body in try/catch error logging.`);
    }
  }
  return errors;
}

export function lintRepoSyntax(repoRoot = REPO_ROOT) {
  const files = walkRepoFiles(repoRoot);
  return [
    ...checkYamlFiles(repoRoot, files),
    ...checkJsonFiles(repoRoot, files),
    ...checkPackageScriptTargets(repoRoot),
    ...checkShellFiles(repoRoot, files),
    ...checkPowershellFiles(repoRoot, files),
    ...checkTaskWrapperInvariants(repoRoot, files),
  ];
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const errors = lintRepoSyntax(REPO_ROOT);
  for (const err of errors) console.error(err);
  if (errors.length > 0) process.exit(1);
  console.log('PASS: All YAML, JSON, shell, PowerShell, and package.json script targets are valid.');
}
