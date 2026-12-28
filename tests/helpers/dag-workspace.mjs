import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { CLI_MAX_BUFFER } from '../../core/spawn-cli.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

/**
 * build-dag.mjs writes to the directory that holds the kb-sync checkout. This builds a
 * throwaway one, so its tests run from any checkout and never touch the real workspace.
 */
export async function createDagWorkspace() {
  const rootDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dag-workspace-')));
  const repo = path.join(rootDir, 'kb-sync');
  for (const dir of ['core', 'modules', 'schemas', 'scripts']) {
    fs.cpSync(path.join(REPO_ROOT, dir), path.join(repo, dir), { recursive: true });
  }
  fs.symlinkSync(fs.realpathSync(path.join(REPO_ROOT, 'node_modules')), path.join(repo, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(rootDir, 'README.md'), '# Workspace\n');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd: rootDir, stdio: 'ignore', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
  git('init', '-q');
  git('add', 'README.md');
  git('commit', '-qm', 'init', '--no-verify');

  const script = path.join(repo, 'scripts', 'build-dag.mjs');
  return {
    rootDir,
    dag: await import(pathToFileURL(script).href),
    buildDag: (...args) => execFileSync(process.execPath, [script, ...args], { cwd: rootDir, encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }),
    cleanup: () => {
      fs.unlinkSync(path.join(repo, 'node_modules'));
      fs.rmSync(rootDir, { recursive: true, force: true });
    },
  };
}
