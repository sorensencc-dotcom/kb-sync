import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_FACT_REGISTRY_BYTES, MAX_PACK_BYTES, partitionPackIntoChunks } from '../core/nlm-chunker.mjs';
import { formatFactRegistrySection, isSoftwareEntityLeak, passesMasterKbPromotionGates, THEMATIC_PACK_MAP } from '../scripts/consolidate-pack.mjs';
import { loadRollingLedgerState, matchesSourceTitle, ROLLING_LEDGER_MAPPINGS, saveRollingLedgerState, stripBom } from '../scripts/pipeline/sync-rolling-ledgers.mjs';
import { detectReadySignal, resolveTopicTargetDir } from '../scripts/trm-ingest-drive.mjs';
import { validateProposalSchema } from '../modules/obsidian/synthesize-wiki.ts';

test('nlm-chunker: MAX_PACK_BYTES stays <= 340 KiB and partitions oversized items', () => {
  assert.ok(MAX_PACK_BYTES <= 340 * 1024, `MAX_PACK_BYTES=${MAX_PACK_BYTES} exceeds 340 KiB`);
  assert.ok(MAX_FACT_REGISTRY_BYTES <= 40 * 1024);

  const items = [
    { relPath: 'docs/a.md', content: 'A'.repeat(2000) },
    { relPath: 'docs/b.md', content: 'B'.repeat(2000) },
  ];
  const shards = partitionPackIntoChunks({ slug: 'test', title: 'Test Pack' }, items, []);
  assert.ok(Array.isArray(shards) && shards.length >= 1);
  for (const shard of shards) {
    assert.ok(Buffer.byteLength(shard.payload, 'utf8') <= MAX_PACK_BYTES);
  }
});

test('consolidate-pack: blocks software entity leaks from historical packs and defines thematic packs', () => {
  assert.ok(Array.isArray(THEMATIC_PACK_MAP) && THEMATIC_PACK_MAP.length > 0);
  assert.equal(isSoftwareEntityLeak('wiki/entities/kb-sync--scripts-foo.mjs--1234.md', '# Entity\nSource: `scripts/foo.mjs`'), true);
  assert.equal(isSoftwareEntityLeak('wiki/personal/journal.md', '# Daily Reflection\nWent for a walk.'), false);
});

test('git-hooks/drift-report.sh: skips during rebase, merge, and cherry-pick', () => {
  const hook = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'scripts', 'git-hooks', 'drift-report.sh'), 'utf8');
  assert.match(hook, /REBASE_HEAD|rebase-merge|rebase-apply/);
  assert.match(hook, /MERGE_HEAD/);
  assert.match(hook, /CHERRY_PICK_HEAD/);
});

test('consolidate-pack: passesMasterKbPromotionGates and formatFactRegistrySection enforce domain isolation and byte cap', () => {
  assert.equal(passesMasterKbPromotionGates('wiki/personal/note.md', '# Personal Note\nReflections.', { category: 'personal' }).allowed, true);
  assert.equal(passesMasterKbPromotionGates('wiki/entities/kb-sync--scripts-foo.mjs--1234.md', '# Entity\nSource: `scripts/foo.mjs`', { category: 'entities' }).allowed, false);

  const facts = Array.from({ length: 20 }, (_, i) => ({ id: `F-${i}`, statement: 'X'.repeat(500), source: 'doc.md' }));
  const section = formatFactRegistrySection(facts, 1024);
  assert.ok(Buffer.byteLength(section, 'utf8') <= 1024 + 256);
});

test('sync-rolling-ledgers & trm-ingest-drive & synthesize-wiki contracts', () => {
  assert.equal(stripBom('\uFEFFhello'), 'hello');
  assert.ok(ROLLING_LEDGER_MAPPINGS.length > 0);
  assert.equal(matchesSourceTitle('TRM Staging & Gap Sweep — Rolling Log.md', 'TRM Staging & Gap Sweep — Rolling Log.md'), true);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-state-'));
  try {
    const stateFile = path.join(dir, 'state.json');
    saveRollingLedgerState(stateFile, { testKey: { sha256: 'abc' } });
    assert.equal(loadRollingLedgerState(stateFile).testKey.sha256, 'abc');

    assert.equal(typeof detectReadySignal('GAP-01-findings READY.md'), 'object');
    const targetDir = resolveTopicTargetDir({ topic: 'kb', date: '2026-12-27', KB_SYNC_ROOT: dir, conversationsDir: path.join(dir, 'conv') });
    assert.ok(targetDir.startsWith(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const errs = validateProposalSchema({ title: 'Log', category: 'concepts', status: 'active', vaultPath: 'Log.md', citations: [], body: 'b', summary: 's' }, new Set());
  assert.ok(errs.some((e) => e.includes('Log.md')));
});
