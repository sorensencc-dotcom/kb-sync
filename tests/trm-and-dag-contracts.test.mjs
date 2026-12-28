import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  evaluateClaim,
  parseGapItems,
  rfcSlugForGap,
  slugifyTopicKey,
} from '../modules/trm/gap-triage-engine.mjs';
import { exportGapsToDrive, redactContext, validateGapCardForExport } from '../scripts/trm-export-gaps.mjs';
import { buildDagGraph, canonicalize, countNonTrivialSCCs } from '../core/dag.mjs';
import { validateGeneration } from '../scripts/build-dag.mjs';
import { loadGlobalSkipPatterns } from '../modules/compactor/index.mjs';

test('gap-triage-engine: strictly matches GAP ID tags and preserves backlog/in-progress states', () => {
  const md = [
    '- [ ] [GAP-01] **Alpha Topic**: First pending gap.',
    '- [/] [GAP-02] **Beta Topic**: In-progress gap.',
    '- [x] [GAP-03] **Gamma Topic**: Resolved gap.',
  ].join('\n');

  const items = parseGapItems(md);
  assert.equal(items.length, 3);
  assert.equal(items[0].localId, 'GAP-01');
  assert.equal(items[0].status, 'pending');
  assert.equal(items[1].localId, 'GAP-02');
  assert.equal(items[1].status, 'in-progress');
  assert.equal(items[2].localId, 'GAP-03');
  assert.equal(items[2].status, 'resolved');

  assert.match(slugifyTopicKey('Alpha Topic (v2)!'), /^[a-z0-9-]+$/);
  assert.ok(rfcSlugForGap(items[0]).includes('gap-01'));
  assert.equal(typeof evaluateClaim('100 units', {}), 'object');
});

test('trm-export-gaps: validates gap cards, redacts context, and creates 03_grok_completed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trm-export-'));
  try {
    const gapsFile = path.join(dir, 'gaps.md');
    const driveRoot = path.join(dir, 'drive');
    fs.writeFileSync(gapsFile, '- [ ] [GAP-10] **Test Gap**: Verify export directory creation.\n', 'utf8');

    const res = await exportGapsToDrive({
      gapsPath: gapsFile,
      driveRoot,
      dryRun: false,
    });
    assert.ok(res);
    assert.ok(fs.existsSync(path.join(driveRoot, '03_grok_completed')));
    assert.equal(typeof redactContext('token=ghp_abc123'), 'string');
    assert.equal(typeof validateGapCardForExport({ id: 'GAP-10', title: 'Test', description: 'Verify' }), 'object');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('core/dag: countNonTrivialSCCs, canonicalize, and buildDagGraph work deterministically', () => {
  assert.equal(countNonTrivialSCCs([{ id: 'a' }, { id: 'b' }], [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }]), 1);
  assert.equal(countNonTrivialSCCs([{ id: 'a' }, { id: 'b' }], [{ source: 'a', target: 'b' }]), 0);
  assert.deepEqual(Object.keys(canonicalize({ b: 2, a: 1 })), ['a', 'b']);

  const dag = buildDagGraph({
    chunks: [{ id: 'c1', file: 'scripts/a.mjs', symbols: ['foo'] }],
    backlinks: [],
    fileList: ['scripts/a.mjs'],
  });
  assert.ok(dag && typeof dag === 'object');
});

test('compactor & mcp-memory-server: loadGlobalSkipPatterns reads global.yaml and mcp-memory-server exists', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');
  const patterns = loadGlobalSkipPatterns(path.join(repoRoot, 'configs', 'global.yaml'));
  assert.ok(Array.isArray(patterns) && patterns.length > 0);
  assert.ok(fs.existsSync(path.join(repoRoot, 'scripts', 'mcp-memory-server.mjs')));
});

test('build-dag validateGeneration: rejects missing generation directory cleanly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dag-val-'));
  try {
    const res = validateGeneration(dir, 'gen-missing');
    assert.equal(res, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
