import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCANNER = fileURLToPath(new URL('../scripts/secret-scan.mjs', import.meta.url));
const MAX_BUFFER = 64 * 1024 * 1024;
// Split so that this file does not trip the scanner.
const FAKE_KEY = `AKIA${'ABCDEFGHIJKLMNOP'}`;

function scanStaged(t, files) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(repo, name), content);
  for (const args of [['init', '--quiet'], ['add', '-A']]) {
    const git = spawnSync('git', args, { cwd: repo, encoding: 'utf8', timeout: 20000, maxBuffer: MAX_BUFFER });
    assert.equal(git.status, 0, git.stderr);
  }
  return spawnSync(process.execPath, [SCANNER], { cwd: repo, encoding: 'utf8', timeout: 20000, maxBuffer: MAX_BUFFER });
}

test('passes clean staged files', (t) => {
  assert.equal(scanStaged(t, { 'a.txt': 'nothing here\n' }).status, 0);
});

test('finds a credential in a staged file over 1 MiB', (t) => {
  const result = scanStaged(t, { 'big.txt': `${'x'.repeat(2 * 1024 * 1024)}\n${FAKE_KEY}\n` });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /big\.txt: aws-access-key-id/);
});

test('finds a credential in a staged file with a non-ASCII name', (t) => {
  const result = scanStaged(t, { 'résumé.txt': `${FAKE_KEY}\n` });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /résumé\.txt: aws-access-key-id/);
});

test('finds a credential added to a renamed file', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8', timeout: 20000, maxBuffer: MAX_BUFFER });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '--quiet');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  fs.writeFileSync(path.join(repo, 'old.txt'), Array.from({ length: 50 }, (_, i) => `line ${i}`).join('\n'));
  git('add', '-A');
  git('commit', '--quiet', '-m', 'init');
  git('mv', 'old.txt', 'new.txt');
  fs.appendFileSync(path.join(repo, 'new.txt'), `\n${FAKE_KEY}\n`);
  git('add', '-A');
  const result = spawnSync(process.execPath, [SCANNER], { cwd: repo, encoding: 'utf8', timeout: 20000, maxBuffer: MAX_BUFFER });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /new\.txt: aws-access-key-id/);
});
