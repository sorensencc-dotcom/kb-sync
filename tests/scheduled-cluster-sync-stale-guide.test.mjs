import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const task of ['Ops', 'Research']) {
  test(`KB-Sync-${task} tolerates an unavailable architecture-guide refresh`, () => {
    const wrapper = fs.readFileSync(
      path.join(repoRoot, 'scripts', `schedule-task-wrapper-KB-Sync-${task}.ps1`),
      'utf8'
    );

    assert.match(wrapper, /\$ArgsList\s*\+=\s*["']--allow-stale-drive-guide["']/);
  });
}

test('the catch-up DAG tolerates an unavailable architecture-guide refresh', () => {
  const dag = fs.readFileSync(path.join(repoRoot, 'modules', 'wiki', 'nightly-dag.ts'), 'utf8');
  assert.match(dag, /'--mode=catchup', '--allow-stale-drive-guide'/);
});

for (const wrapperName of [
  'schedule-task-wrapper-KB-Sync-Catchup.ps1',
  'schedule-task-wrapper-TRM-Drive-Sync.ps1'
]) {
  test(`${wrapperName} prepends antigravity bin directory to PATH for gdrive CLI`, () => {
    const wrapper = fs.readFileSync(path.join(repoRoot, 'scripts', wrapperName), 'utf8');
    assert.match(wrapper, /\.gemini\\antigravity\\bin/);
  });
}
