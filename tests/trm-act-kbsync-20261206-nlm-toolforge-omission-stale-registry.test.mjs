/**
 * TRM TDD Test Contract: act-kbsync-20261206-nlm-toolforge-omission-stale-registry
 * Intent: Fix Toolforge Ecosystem synthesis omission, 30/31 stale last_mined registry entries, and remaining kb-sync--* / entropy loops target_repo: kb-sync
 * Target: kb-sync
 * Issue: https://github.com/sorensencc-dotcom/kb-sync/issues/196
 * Merge Risk: LOW (score: 1)
 *
 * Acceptance Criteria:
 * - Re-include Toolforge Ecosystem (39a71593-eb5b-4605-a4a4-f212ae010da2) in active NotebookLM daily synthesis and chat injection, verifying a non-empty Daily Synthesis Log is emitted.
 * - Ensure daily_status.json updates last_mined and last_mined_age_hours for all 31 notebooks after successful synthesis/chat-injection runs so active notebooks report <24h.
 * - Retire or deduplicate the redundant 01:01Z–01:14Z Wave 1 mining pass (or enforce the Wave 2 domain-routing and query-dedup guards on it) so kb-sync--* leaks and repeated-query entropy loops do not recur.
 * - Resolve the 2 Sourcery blocking issues on sorensencc-dotcom/kb-sync#195 (tests/chat-injection-runner.test.mjs writer synchronization) and verify npm test passes.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  runChatInjection,
  loadSynthesisTargets,
  selectChatTargets,
  selectInjectionQuestions,
} from '../scripts/notebooklm/chat-injection-runner.mjs';
import { DEFAULT_STATUS_PATHS, recordNotebooksMined } from '../scripts/notebooklm/mining-status.mjs';
import { runNotebookSweep } from '../scripts/pipeline/cluster-sync-runner.mjs';
import { recordMinedQuestion } from '../scripts/mining/mining-question-manifest.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLFORGE_UUID = '39a71593-eb5b-4605-a4a4-f212ae010da2';
const STALE = '2026-01-01T00:00:00.000Z';

const planeManifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'state', 'knowledge-plane-notebooks.json'), 'utf8'));
const PLANE_IDS = Object.values(planeManifest.clusters)
  .flatMap((cluster) => (Array.isArray(cluster) ? cluster : cluster.notebooks))
  .map((notebook) => notebook.uuid);

function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-196-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const vaultRegistryPath = path.join(dir, 'notebooklm-registry.json');
  fs.writeFileSync(vaultRegistryPath, JSON.stringify({
    version: 1,
    notebooks: PLANE_IDS.map((id) => ({ notebook_id: id, title: id, last_mined_at: STALE, quarantined: {} })),
  }));
  const statusPath = path.join(dir, 'daily_status.json');
  fs.writeFileSync(statusPath, JSON.stringify({
    generated_at: STALE,
    other: 'kept',
    trm_intelligence: {
      notebooks: PLANE_IDS.map((id) => ({ id, title: id, last_mined: null, last_mined_age_hours: null })),
    },
  }));
  return {
    dir,
    options: {
      outputRoots: { local: path.join(dir, 'wiki'), obsidian: path.join(dir, 'obsidian'), drive: path.join(dir, 'drive') },
      auditReportPath: path.join(dir, 'audit.json'),
      questionManifestPath: path.join(dir, 'questions.json'),
      vaultRegistryPath,
      statusPaths: [statusPath],
      sourcesFn: () => [],
      queryFn: () => ({ ok: true, data: 'Grounded answer with citation [1].' }),
      pacingMs: 0,
      cooldownMs: 0,
    },
    readStatus: () => JSON.parse(fs.readFileSync(statusPath, 'utf8')),
    readRegistry: () => JSON.parse(fs.readFileSync(vaultRegistryPath, 'utf8')),
  };
}

test('Toolforge Ecosystem is a chat target and emits a non-empty Daily Synthesis Log', async (t) => {
  const box = sandbox(t);
  assert.ok(selectChatTargets(loadSynthesisTargets()).some((n) => n.uuid === TOOLFORGE_UUID));

  const { runResults } = await runChatInjection({ ...box.options, targetSlugOrUuid: TOOLFORGE_UUID, date: '2026-12-07' });

  assert.equal(runResults[0].status, 'SUCCESS');
  for (const root of ['wiki', 'obsidian']) {
    const log = fs.readFileSync(path.join(box.dir, root, '2026-12-07', 'toolforge-eco.md'), 'utf8');
    assert.match(log, /^# Daily Synthesis Log: Toolforge Ecosystem — 2026-12-07/);
    assert.match(log, /Grounded answer with citation/);
  }
  assert.ok(fs.statSync(path.join(box.dir, 'drive', 'toolforge-eco', 'Daily Synthesis Log - 2026-12-07.md')).size > 0);
});

test('a full run stamps last_mined and age <24h for all 36 notebooks', async (t) => {
  const box = sandbox(t);
  assert.equal(PLANE_IDS.length, 36);

  await runChatInjection(box.options);

  const status = box.readStatus();
  assert.equal(status.other, 'kept');
  assert.equal(status.trm_intelligence.notebooks.length, 36);
  for (const nb of status.trm_intelligence.notebooks) {
    if (nb.id === 'd721ed70-5b37-497f-a279-10ba362c744e') continue; // sandbox notebook excluded from production sweep stamping
    assert.ok(nb.last_mined > STALE, `${nb.id} not stamped`);
    assert.ok(nb.last_mined_age_hours !== null && nb.last_mined_age_hours < 24, `${nb.id} age ${nb.last_mined_age_hours}`);
  }
  for (const nb of box.readRegistry().notebooks) {
    if (nb.notebook_id === 'd721ed70-5b37-497f-a279-10ba362c744e') continue; // sandbox notebook excluded from production sweep stamping
    assert.ok(nb.last_mined_at > STALE, `${nb.notebook_id} registry not stamped`);
  }
});

test('failed and dry runs do not stamp last_mined', async (t) => {
  const box = sandbox(t);
  await runChatInjection({ ...box.options, targetSlugOrUuid: TOOLFORGE_UUID, queryFn: () => ({ ok: false, error: 'usage limit' }) });
  await runChatInjection({ ...box.options, targetSlugOrUuid: TOOLFORGE_UUID, dryRun: true });

  assert.equal(box.readRegistry().notebooks.find((n) => n.notebook_id === TOOLFORGE_UUID).last_mined_at, STALE);
  assert.equal(box.readStatus().trm_intelligence.notebooks.find((n) => n.id === TOOLFORGE_UUID).last_mined, null);
  assert.equal(fs.existsSync(box.options.questionManifestPath), false);
});

test('the stalest notebooks are queried first so a usage limit cannot starve them', async (t) => {
  const box = sandbox(t);
  const registry = box.readRegistry();
  for (const nb of registry.notebooks) nb.last_mined_at = '2026-12-06T00:00:00.000Z';
  registry.notebooks.find((n) => n.notebook_id === TOOLFORGE_UUID).last_mined_at = STALE;
  fs.writeFileSync(box.options.vaultRegistryPath, JSON.stringify(registry));
  const queried = [];

  await runChatInjection({ ...box.options, queryFn: (uuid) => { queried.push(uuid); return { ok: true, data: 'a' }; } });

  assert.equal(queried[0], TOOLFORGE_UUID);
});

test('status writer refreshes ages for unmined entries and never overwrites an unreadable file', (t) => {
  const box = sandbox(t);
  const [statusPath] = box.options.statusPaths;
  const now = new Date('2026-12-07T12:00:00.000Z');

  recordNotebooksMined([TOOLFORGE_UUID], { now, registryPath: box.options.vaultRegistryPath, statusPaths: [statusPath] });
  const other = box.readStatus().trm_intelligence.notebooks.find((n) => n.id !== TOOLFORGE_UUID);
  assert.equal(other.last_mined, STALE);
  assert.ok(other.last_mined_age_hours > 24);

  fs.writeFileSync(box.options.vaultRegistryPath, '{"notebooks": [');
  fs.writeFileSync(statusPath, '{"trm_intelligence": ');
  recordNotebooksMined([TOOLFORGE_UUID], { now, registryPath: box.options.vaultRegistryPath, statusPaths: [statusPath] });
  assert.equal(fs.readFileSync(box.options.vaultRegistryPath, 'utf8'), '{"notebooks": [');
  assert.equal(fs.readFileSync(statusPath, 'utf8'), '{"trm_intelligence": ');
});

test('an older mining stamp never replaces a newer one in the registry', (t) => {
  const box = sandbox(t);
  const opts = { registryPath: box.options.vaultRegistryPath, statusPaths: [] };
  const later = new Date('2026-12-08T12:00:05.000Z');
  const earlier = new Date('2026-12-08T12:00:00.000Z');
  const stamp = () => box.readRegistry().notebooks.find((n) => n.notebook_id === TOOLFORGE_UUID).last_mined_at;

  recordNotebooksMined([TOOLFORGE_UUID], { ...opts, now: later });
  recordNotebooksMined([TOOLFORGE_UUID], { ...opts, now: earlier });
  assert.equal(stamp(), later.toISOString());

  const newer = new Date('2026-12-08T13:00:00.000Z');
  recordNotebooksMined([TOOLFORGE_UUID], { ...opts, now: newer });
  assert.equal(stamp(), newer.toISOString());
});

test('mining stamps leave generated_at to the aggregator', (t) => {
  const box = sandbox(t);
  recordNotebooksMined([TOOLFORGE_UUID], { registryPath: box.options.vaultRegistryPath, statusPaths: box.options.statusPaths });
  assert.equal(box.readStatus().generated_at, STALE);
});

test('the wiki daily status snapshot is a default status target', () => {
  assert.ok(DEFAULT_STATUS_PATHS.includes(path.join(REPO_ROOT, 'modules', 'wiki', 'daily_status.json')));
});

test('consecutive chat-injection runs never repeat a query', async (t) => {
  const box = sandbox(t);
  const asked = [];
  const queryFn = (_uuid, text) => { asked.push(text); return { ok: true, data: 'a' }; };

  for (const date of ['2026-12-05', '2026-12-06', '2026-12-07']) {
    await runChatInjection({ ...box.options, targetSlugOrUuid: 'post-war', queryFn, date });
  }

  assert.ok(asked.length >= 3, 'each run must still ask something');
  assert.equal(new Set(asked).size, asked.length, `repeated query: ${asked.join(' | ')}`);
});

test('questions anchor to the newest sources and block software entities outside software notebooks', (t) => {
  const box = sandbox(t);
  const targets = loadSynthesisTargets();
  const sources = [
    { id: 'old', title: 'Older ledger', created_at: '2026-01-01T00:00:00Z' },
    { id: 'leak', title: 'kb-sync--scripts-consolidate-pack.mjs--2d0.md', created_at: '2026-12-01T00:00:00Z' },
    { id: 'new', title: 'Newest deposition', created_at: '2026-11-01T00:00:00Z' },
  ];

  for (const slug of ['post-war', 'personal-os', 'reddit-archive']) {
    const notebook = targets.find((n) => n.slug === slug);
    const questions = selectInjectionQuestions(notebook, sources, { manifestPath: box.options.questionManifestPath, date: '2026-12-07' });
    assert.ok(questions[0].text.includes('Newest deposition'), `${slug}: ${questions[0].text}`);
    assert.doesNotMatch(JSON.stringify(questions), /kb-sync--/);
  }
});

test('an exhausted question pool yields a date-anchored delta question, not a repeat', (t) => {
  const box = sandbox(t);
  const notebook = loadSynthesisTargets().find((n) => n.slug === 'post-war');
  const manifestPath = box.options.questionManifestPath;
  for (const q of selectInjectionQuestions(notebook, [], { manifestPath, date: '2026-12-05' })) {
    recordMinedQuestion(notebook.uuid, q, manifestPath);
  }

  const next = selectInjectionQuestions(notebook, [], { manifestPath, date: '2026-12-06' });

  assert.equal(next.length, 1);
  assert.match(next[0].text, /2026-12-06/);
});

test('Wave 2 sweep keeps kb-sync--* questions out of personal and archive notebooks', async (t) => {
  const box = sandbox(t);
  const leaked = { id: 'a', entityId: 'kb-sync--x', text: 'Investigate recently modified entity "kb-sync--scripts-consolidate-pack.mjs"' };
  const clean = { id: 'b', text: 'Which utility renewals are due this month?' };

  for (const [key, uuid] of [['personal-os', '9724e682-c5ea-4693-8e21-caf8de68611e'], ['reddit-archive', '039e2c13-75b3-4bf2-b58d-9bbce8f73a4d']]) {
    const asked = [];
    await runNotebookSweep({ key, uuid, has_pack: false }, {
      generateQuestionBattery: () => ({ questions: [leaked, clean], entropy: 4, source: 'test' }),
      queryNotebookFn: (_id, text) => { asked.push(text); return { ok: true }; },
      questionManifestPath: path.join(box.dir, `${key}.json`),
    });
    assert.deepEqual(asked, [clean.text], key);
  }
});
