import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  archiveRollingDoc,
  runRollingDocsRetention,
  archiveFilenameFor,
} from '../scripts/pipeline/archive-rolling-docs.mjs';

test('archiveRollingDoc moves entries older than 14 days into monthly archive files without data loss', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolling-archive-test-'));
  try {
    const docName = 'Operational Ideas Harvest — Rolling Log.md';
    const docPath = path.join(tmpDir, docName);
    const content = [
      '# Operational Ideas Harvest — Rolling Log',
      '',
      'Rolling intake header.',
      '',
      '## 2026-12-20 — Recent Idea',
      'Keep this entry.',
      '',
      '## 2026-12-07 — Boundary Day Idea',
      'Exactly 14 days old; keep inclusive.',
      '',
      '## 2026-12-06 — Old December Idea',
      '15 days old; archive to 2026-12.',
      '',
      '## 2026-11-28 — Old November Idea',
      'Archive to 2026-11.',
      '',
    ].join('\n');
    fs.writeFileSync(docPath, content, 'utf8');

    const res = archiveRollingDoc(docPath, { now: '2026-12-21T12:00:00Z', retentionDays: 14 });
    assert.equal(res.keptCount, 2);
    assert.equal(res.archivedCount, 2);
    assert.equal(res.cutoffIso, '2026-12-07');

    const active = fs.readFileSync(docPath, 'utf8');
    assert.ok(active.includes('2026-12-20 — Recent Idea'));
    assert.ok(active.includes('2026-12-07 — Boundary Day Idea'));
    assert.ok(!active.includes('2026-12-06 — Old December Idea'));
    assert.ok(!active.includes('2026-11-28 — Old November Idea'));

    const decArchive = fs.readFileSync(path.join(tmpDir, archiveFilenameFor(docName, '2026-12')), 'utf8');
    const novArchive = fs.readFileSync(path.join(tmpDir, archiveFilenameFor(docName, '2026-11')), 'utf8');
    assert.ok(decArchive.includes('2026-12-06 — Old December Idea'));
    assert.ok(decArchive.includes('15 days old; archive to 2026-12.'));
    assert.ok(novArchive.includes('2026-11-28 — Old November Idea'));
    assert.ok(novArchive.includes('Archive to 2026-11.'));

    // Second run is a clean no-op
    const rerun = archiveRollingDoc(docPath, { now: '2026-12-21T12:00:00Z', retentionDays: 14 });
    assert.equal(rerun.archivedCount, 0);
    assert.equal(rerun.keptCount, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runRollingDocsRetention handles both research-gaps rolling docs and skips missing files cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolling-archive-batch-'));
  try {
    const gapsDoc = path.join(tmpDir, 'TRM Operational Gaps & Synthesis.md');
    fs.writeFileSync(gapsDoc, '# TRM Operational Gaps & Synthesis\n\n## 2026-11-15 — Stale Gap\nDetails.\n\n## 2026-12-19 — Fresh Gap\nDetails.\n', 'utf8');

    const results = runRollingDocsRetention({ dir: tmpDir, now: '2026-12-21T00:00:00Z' });
    assert.equal(results.length, 2);
    assert.equal(results[0].archivedCount, 1);
    assert.equal(results[0].keptCount, 1);
    assert.equal(results[1].skipped, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('archiveRollingDoc reports native .gdoc stubs clearly instead of rewriting JSON pointers', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rolling-archive-gdoc-'));
  try {
    const gdocPath = path.join(tmpDir, 'Operational Ideas Harvest - Rolling Log.md.gdoc');
    fs.writeFileSync(gdocPath, JSON.stringify({ doc_id: 'fake-gdoc-id' }), 'utf8');

    const results = runRollingDocsRetention({ dir: tmpDir, now: '2026-12-21T00:00:00Z' });
    assert.equal(results[1].skipped, true);
    assert.ok(results[1].reason.includes('native_gdoc_stub'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
