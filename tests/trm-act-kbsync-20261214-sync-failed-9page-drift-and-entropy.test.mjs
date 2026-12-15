import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  synthesizeDynamicQuestions,
  selectInjectionQuestions,
} from '../scripts/notebooklm/chat-injection-runner.mjs';
import {
  filterDomainSources,
} from '../scripts/notebooklm/source-domain-policy.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('sync status and nine drifted pages are reconciled', () => {
  const sync = JSON.parse(fs.readFileSync(path.join(root, '.sync-status.json'), 'utf8'));
  assert.equal(sync.status, 'SUCCESS');
  assert.equal(sync.stage1_success, true);
  assert.equal(sync.stage2_success, true);
  const drift = JSON.parse(fs.readFileSync(path.join(root, '.drift-report.json'), 'utf8'));
  assert.equal(drift.status, 'NO_DRIFT');
  assert.deepEqual(drift.drifted_sources, []);
  const daily = JSON.parse(fs.readFileSync(path.join(root, 'modules/wiki/daily_status.json'), 'utf8'));
  assert.equal(daily.kb_sync.sync_status, 'SUCCESS');
  assert.equal(daily.kb_sync.drift_stale_pages, 0);
  assert.deepEqual(daily.kb_sync.drifted_files, []);
});

test('seeded question selection changes repeated injections for the three affected notebooks', () => {
  const notebooks = [
    { slug: 'kb-testing', title: 'KB - Testing Sandbox', section: 'operational_buffers', uuid: 'd721ed70-5b37-497f-a279-10ba362c744e' },
    { slug: 'willow-run', title: 'CIC - Willow Run', section: 'historical', uuid: '6fd7c40b-df90-444b-9c7a-a64682925856' },
    { slug: 'photo-archive', title: 'The Sorensen Photographic Archive', section: 'historical', uuid: 'fd0e0e4e-6890-4fb9-89bf-b9e568295e7a' },
  ];
  for (const notebook of notebooks) {
    const first = synthesizeDynamicQuestions(notebook, { seed: '2026-12-15-turn-1' });
    const second = synthesizeDynamicQuestions(notebook, { seed: '2026-12-15-turn-2' });
    assert.ok(first.length >= 2);
    assert.equal(new Set(first.map((q) => q.text)).size, first.length);
    assert.notDeepEqual(first.map((q) => q.text), second.map((q) => q.text), notebook.slug);
  }
});

test('source domain policy restores IronLedger core sources and rejects Willys recipe sources', () => {
  const sources = [
    { id: 'iron-core', title: 'IronLedger Architecture — Core' },
    { id: 'iron-ledger', title: 'IronLedger Ledger and KMS' },
    { id: 'recipe', title: 'Easy Weeknight Recipe Collection' },
    { id: 'willys-core', title: 'Willys-Overland CJ-2A Records' },
  ];
  assert.deepEqual(
    filterDomainSources('ironledger', sources).map((source) => source.id),
    ['iron-core', 'iron-ledger'],
  );
  assert.deepEqual(
    filterDomainSources('willys-overland', sources).map((source) => source.id),
    ['willys-core'],
  );
});

test('selectInjectionQuestions passes a turn seed and deduplicates question text', () => {
  const notebook = { slug: 'willow-run', title: 'CIC - Willow Run', section: 'historical', uuid: '6fd7c40b-df90-444b-9c7a-a64682925856' };
  const first = selectInjectionQuestions(notebook, [], { date: '2026-12-15', seed: '2026-12-15-turn-1', manifestPath: path.join(root, '.missing-manifest.json') });
  const second = selectInjectionQuestions(notebook, [], { date: '2026-12-15', seed: '2026-12-15-turn-2', manifestPath: path.join(root, '.missing-manifest.json') });
  assert.equal(new Set(first.map((q) => q.text)).size, first.length);
  assert.notDeepEqual(first.map((q) => q.text), second.map((q) => q.text));
});
