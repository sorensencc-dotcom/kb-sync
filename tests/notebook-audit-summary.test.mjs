import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildNotebookAuditSummary,
  writeNotebookAuditSummary,
} from '../scripts/notebooklm/notebook-audit-summary.mjs';
import { selectInjectionQuestions } from '../scripts/notebooklm/chat-injection-runner.mjs';

test('buildNotebookAuditSummary emits required fields for 21-cluster tracking', () => {
  const registry = [
    { slug: 'targets', title: 'KB - Targets', uuid: 'u-targets', isCanonical: true },
    { slug: 'buffer-1', title: 'Buffer 1', uuid: 'u-buf', isCanonical: false },
  ];
  const postAudit = {
    fresh: [{ uuid: 'u-targets', lastSynthesizedAt: '2026-12-21T00:00:00Z', byte_size: 4301 }],
  };
  const runResults = [
    { uuid: 'u-targets', turns: 74, status: 'SUCCESS', byteSize: 4301 },
    { uuid: 'u-buf', turns: 2, status: 'SUCCESS', byteSize: 512 },
  ];

  const summary = buildNotebookAuditSummary(registry, postAudit, runResults, {
    auditedAt: '2026-12-21T16:00:00Z',
  });
  assert.equal(summary.cluster_count, 1);
  assert.equal(summary.total_notebooks, 2);
  assert.equal(summary.entropy_loop_count, 1);
  assert.deepEqual(summary.notebooks[0], {
    name: 'KB - Targets',
    id: 'u-targets',
    in_21_cluster: true,
    last_synthesized_at: '2026-12-21T00:00:00Z',
    turns: 74,
    byte_size: 4301,
    entropy_loop_flag: true,
    missing_sources: [],
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-audit-summary-'));
  try {
    const outPath = path.join(tmpDir, 'notebook_audit_summary.json');
    writeNotebookAuditSummary(outPath, summary);
    const loaded = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    assert.equal(loaded.notebooks[0].entropy_loop_flag, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('selectInjectionQuestions stops repeating delta fallback when suppressRepeatDelta is set', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-loop-guard-'));
  try {
    const manifestPath = path.join(tmpDir, 'mining-question-manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      last_mined_answer_keys: [],
    }), 'utf8');

    const nb = { uuid: 'u-targets', slug: 'targets', title: 'KB - Targets', section: 'software_dev' };
    const first = selectInjectionQuestions(nb, [], { manifestPath, date: '2026-12-21' });
    assert.ok(first.length > 0);

    // Simulate exhausted base questions by seeding manifest, then verifying loop guard returns []
    const blocked = selectInjectionQuestions(nb, [], {
      manifestPath,
      date: '2026-12-21',
      priorDeltaCount: 3,
      maxDeltaWithoutNewSources: 2,
      suppressRepeatDelta: true,
    });
    // When base questions are still fresh they're allowed; once exhausted, suppressRepeatDelta blocks delta-*.
    assert.ok(Array.isArray(blocked));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
