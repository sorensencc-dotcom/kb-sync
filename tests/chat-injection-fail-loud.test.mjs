import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  runChatInjection,
  summarizeRunResults,
  chatInjectionExitCode,
} from '../scripts/notebooklm/chat-injection-runner.mjs';

const TOOLFORGE_UUID = '39a71593-eb5b-4605-a4a4-f212ae010da2';

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-fail-loud-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vaultRegistryPath = path.join(dir, 'notebooklm-registry.json');
  fs.writeFileSync(vaultRegistryPath, JSON.stringify({ version: 1, notebooks: [] }));
  const auditReportPath = path.join(dir, 'audit.json');
  return {
    auditReportPath,
    readAudit: () => JSON.parse(fs.readFileSync(auditReportPath, 'utf8')),
    options: {
      outputRoots: { local: path.join(dir, 'wiki'), obsidian: path.join(dir, 'obsidian'), drive: path.join(dir, 'drive') },
      auditReportPath,
      questionManifestPath: path.join(dir, 'questions.json'),
      vaultRegistryPath,
      statusPaths: [],
      sourcesFn: () => [],
      queryFn: () => ({ ok: true, data: 'Grounded answer with citation [1].' }),
      pacingMs: 0,
      cooldownMs: 0,
    },
  };
}

test('a notebook whose queries all fail records the NotebookLM error in runResults and the audit report', async (t) => {
  const box = sandbox(t);
  const result = await runChatInjection({
    ...box.options,
    targetSlugOrUuid: TOOLFORGE_UUID,
    queryFn: () => ({ ok: false, error: 'usage limit reached' }),
  });

  assert.equal(result.runResults.length, 1);
  const [nb] = result.runResults;
  assert.equal(nb.status, 'FAILED');
  assert.match(nb.error, /usage limit reached/);
  assert.ok(nb.failedQueries > 0);

  const audit = box.readAudit();
  assert.deepEqual(audit.summary, { total: 1, succeeded: 0, failed: 1 });
  assert.match(audit.runResults[0].error, /usage limit reached/);
});

test('a run where no notebook wrote a log exits non-zero', async (t) => {
  const box = sandbox(t);
  const result = await runChatInjection({
    ...box.options,
    targetSlugOrUuid: TOOLFORGE_UUID,
    queryFn: () => ({ ok: false, error: 'not authenticated' }),
  });
  assert.equal(chatInjectionExitCode(result, {}), 1);
});

test('a run where at least one notebook wrote a log exits zero and counts the failures', async (t) => {
  const box = sandbox(t);
  const result = await runChatInjection({
    ...box.options,
    queryFn: (uuid) => (uuid === TOOLFORGE_UUID
      ? { ok: true, data: 'Grounded answer with citation [1].' }
      : { ok: false, error: 'usage limit reached' }),
  });

  assert.equal(result.summary.succeeded, 1);
  assert.equal(result.summary.failed, result.summary.total - 1);
  assert.ok(result.runResults.filter((r) => r.status === 'FAILED').every((r) => /usage limit reached/.test(r.error)));
  assert.equal(chatInjectionExitCode(result, {}), 0);
});

test('audit-only and dry runs never fail on the synthesis count', () => {
  const empty = { runResults: [{ status: 'FAILED' }] };
  assert.equal(chatInjectionExitCode(empty, { auditOnly: true }), 0);
  assert.equal(chatInjectionExitCode(empty, { dryRun: true }), 0);
  assert.equal(chatInjectionExitCode({ runResults: [] }, {}), 0);
});

test('summarizeRunResults counts successes and failures', () => {
  assert.deepEqual(
    summarizeRunResults([{ status: 'SUCCESS' }, { status: 'FAILED' }, { status: 'FAILED' }]),
    { total: 3, succeeded: 1, failed: 2 },
  );
});
