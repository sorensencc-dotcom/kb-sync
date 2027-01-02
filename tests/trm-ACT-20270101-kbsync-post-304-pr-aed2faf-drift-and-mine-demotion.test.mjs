import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { runNotebookSweep } from '../scripts/pipeline/cluster-sync-runner.mjs';
const root = path.resolve(import.meta.dirname, '..');
const pageSpecs = [
  ['modules/compactor/secret-pii-sanitizer.mjs', 'wiki/entities/kb-sync--modules-compactor-secret-pii-sanitizer.mjs--0a4dae31.md'],
  ['modules/obsidian/synthesize-wiki.ts', 'wiki/entities/kb-sync--modules-obsidian-synthesize-wiki.ts--90e04332.md'],
  ['tests/secret-pii-sanitizer.test.mjs', 'wiki/entities/kb-sync--tests-secret-pii-sanitizer.test.mjs--889cc935.md'],
  ['tests/synthesize-worker-verification.ts', 'wiki/entities/kb-sync--tests-synthesize-worker-verification.ts--6194af24.md'],
];
test('Full Test Suite no longer schedules the retired Retro Audit workflow', () => {
  const workflows = fs.readdirSync(path.join(root, '.github', 'workflows'));
  assert.equal(workflows.some((file) => /retro.*audit|audit.*retro/i.test(file)), false);
  for (const file of workflows) assert.doesNotMatch(fs.readFileSync(path.join(root, '.github', 'workflows', file), 'utf8'), /retro-full-audit|Retro Audit/i);
});
test('the four reconciled entity pages match their source hashes', () => {
  for (const [source, page] of pageSpecs) {
    const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, source))).digest('hex');
    const inputHash = crypto.createHash('sha256').update(['2', 'kb-sync', source, sourceHash].join(String.fromCharCode(0))).digest('hex');
    const pageText = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(pageText.includes('sourceFile: ' + source));
    assert.ok(pageText.includes('inputHash: ' + inputHash));
    assert.ok(pageText.includes('sha256: ' + sourceHash));
  }
});
test('daily status reports no wiki drift', () => {
  const kb = JSON.parse(fs.readFileSync(path.join(root, 'modules/wiki/daily_status.json'), 'utf8')).kb_sync;
  assert.equal(kb.drift_status, 'NO_DRIFT');
  assert.equal(kb.drift_stale_pages, 0);
  assert.deepEqual(kb.drifted_files, []);
});
test('the next Research Logs mining pass processes a source', async () => {
  const result = await runNotebookSweep({ key: 'research-logs', uuid: 'b8bc161d-495f-42f9-a7d1-ed8692141f6b', has_pack: false }, {
    generateQuestionBattery: () => ({ source: 'research-logs-regression', entropy: 1, sources_processed: 1, questions: [{ id: 'research-logs-source-1', text: 'Verify the next Research Logs source is processed.' }] }),
    queryNotebookFn: async () => ({ ok: true, stdout: '{"answer":"processed"}', stderr: '' }),
    questionManifestPath: path.join(root, '.tmp-research-logs-questions.json'),
  });
  assert.equal(result.status, 'SUCCESS');
  assert.ok(result.sources_processed > 0);
  assert.equal(result.questionsInjected, 1);
});
