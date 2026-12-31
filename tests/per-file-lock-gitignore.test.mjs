import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function ignored(rel) {
  const r = spawnSync('git', ['check-ignore', '-q', '--no-index', rel], { cwd: repoRoot, maxBuffer: CLI_MAX_BUFFER });
  return r.status === 0;
}

// acquireLock(`${file}.lock`) and writeFileAtomic(`${file}.tmp-<pid>-<uuid>`) leave
// these beside a note when a run is killed. Untracked, they trip autoheal's
// dirty-tree check, so they must stay ignored.
test('per-file locks and atomic-write temp files beside notes are git-ignored', () => {
  for (const rel of [
    'TODOS.md.lock',
    'TODOS.md.tmp-4242-0b1c2d3e',
    'obsidian/vault/wiki/lessons/some-lesson.md.lock',
    'obsidian/vault/wiki/Index.md.tmp-1-abc',
    'obsidian/vault/wiki/research/rfc-gap-01.md.lock',
    'notes/pack.md.sources.json.lock',
    'notes/pack.md.sources.json.tmp-9-x',
    '.compaction-overrides.yaml.lock',
    '.compaction-overrides.yaml.tmp-9-x',
    'mount/target/.abstract.lock',
    'mount/target/.overview.tmp-9-x',
  ]) {
    assert.equal(ignored(rel), true, `${rel} should be ignored`);
  }
});

test('the notes and manifests themselves are not ignored', () => {
  for (const rel of ['TODOS.md', 'package-lock.json', 'obsidian/vault/wiki/lessons/some-lesson.md', 'notes/pack.md.sources.json']) {
    assert.equal(ignored(rel), false, `${rel} should not be ignored`);
  }
});
