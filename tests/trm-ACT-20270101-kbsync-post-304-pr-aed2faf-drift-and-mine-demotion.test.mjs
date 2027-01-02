import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { runNotebookSweep } from '../scripts/pipeline/cluster-sync-runner.mjs';
const root = path.resolve(import.meta.dirname, '..');
const pageSpecs = [
  ['modules/compactor/secret-pii-sanitizer.mjs', 'wiki/entities/kb-sync--modules-compactor-secret-pii-sanitizer.mjs--0a4dae31.md'],
  ['modules/obsidian/synthesize-wiki.ts', 'wiki/entities/kb-sync--modules-obsidian-synthesize-wiki.ts--90e04332.md'],
  ['tests/secret-pii-sanitizer.test.mjs', 'wiki/entities/kb-sync--tests-secret-pii-sanitizer.test.mjs--961ff8b7.md'],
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
    const frontmatter = pageText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    assert.ok(frontmatter, page + ' has frontmatter');
    const fields = Object.fromEntries(frontmatter[1].split(/\r?\n/).map((line) => {
      const i = line.indexOf(': ');
      return [line.slice(0, i), line.slice(i + 2)];
    }));
    assert.equal(fields.sourceFile, source);
    assert.equal(fields.inputHash, inputHash);
    assert.equal(fields.sha256, sourceHash);
    assert.ok(pageText.includes('**SHA-256:** `' + sourceHash + '`'), page + ' body hash matches its frontmatter');
  }
});
test('daily status reports no wiki drift', () => {
  const kb = JSON.parse(fs.readFileSync(path.join(root, 'modules/wiki/daily_status.json'), 'utf8')).kb_sync;
  assert.equal(kb.drift_status, 'NO_DRIFT');
  assert.equal(kb.drift_stale_pages, 0);
  assert.deepEqual(kb.drifted_files, []);
});
// A made-up notebook id and a temp quarantine file, so a local run never
// touches the real Research Logs notebook's quarantine entry.
const TEST_NOTEBOOK = { key: 'research-logs', uuid: 'test-research-logs-notebook', has_pack: false };
function isolatedSweepDir(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-research-logs-'));
  const prevQuarantine = process.env.NLM_QUARANTINE_FILE;
  process.env.NLM_QUARANTINE_FILE = path.join(tmp, 'quarantine.json');
  t.after(() => {
    if (prevQuarantine === undefined) delete process.env.NLM_QUARANTINE_FILE;
    else process.env.NLM_QUARANTINE_FILE = prevQuarantine;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  return tmp;
}
test('the next Research Logs mining pass processes a source', async (t) => {
  // Fresh manifest per run: a reused one already holds this question's key, so nothing would be injected.
  const tmp = isolatedSweepDir(t);
  const result = await runNotebookSweep(TEST_NOTEBOOK, {
    generateQuestionBattery: () => ({ source: 'research-logs-regression', entropy: 1, sources_processed: 1, questions: [{ id: 'research-logs-source-1', text: 'Verify the next Research Logs source is processed.' }] }),
    queryNotebookFn: async () => ({ ok: true, stdout: '{"answer":"processed"}', stderr: '' }),
    questionManifestPath: path.join(tmp, 'questions.json'),
  });
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.sources_processed, 1);
  assert.equal(result.questionsInjected, 1);
});
test('a battery without a source count reports it as unknown, not zero', async (t) => {
  const tmp = isolatedSweepDir(t);
  const result = await runNotebookSweep(TEST_NOTEBOOK, {
    generateQuestionBattery: () => ({ source: 'research-logs-regression', entropy: 1, questions: [{ id: 'research-logs-source-2', text: 'Verify an uncounted battery.' }] }),
    queryNotebookFn: async () => ({ ok: true, stdout: '{"answer":"processed"}', stderr: '' }),
    questionManifestPath: path.join(tmp, 'questions.json'),
  });
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.sources_processed, null);
});
