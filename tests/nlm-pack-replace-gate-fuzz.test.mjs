import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  HISTORICAL_NOTEBOOK_IDS,
  KB_TESTING_FIXTURE_SOURCE_ID,
  assertAllowedPackNotebook,
  matchesPackFamily,
  isPackFamilyTitle,
  filterPackFamilySources,
  createSourceDeletionLease,
  listNotebookSources,
  deleteNotebookSource,
  replacePackFamilyAtomic,
  uploadAndReplacePack,
  replaceSinglePack,
} from '../scripts/nlm-pack-replace-gate.mjs';

function makeRng(seed = 0x5f3759df) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (rng, min, max) => min + Math.floor(rng() * (max - min + 1));
const randCase = (rng, str) =>
  [...str].map((c) => (rng() < 0.5 ? c.toLowerCase() : c.toUpperCase())).join('');

const ITERATIONS = 150;

test('fuzz: pack-family symmetry and non-interference on non-pack titles', () => {
  const rng = makeRng(101);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const harnessPrefixes = ['pack_agent_harness', 'repo_knowledge_pack'];
  const nonPackTitles = [
    'Interview transcript - Willow Run.md',
    'User Guide.md',
    'Meeting Notes 2026-12-08.md',
    'CIC Architecture Overview',
    'Ford Politics Memo',
  ];

  for (let i = 0; i < ITERATIONS; i++) {
    const suffix = `_part_${letters[randInt(rng, 0, 25)]}${letters[randInt(rng, 0, 25)]}`;
    const ext = pick(rng, ['.txt', '.bak.txt', '']);
    const title = randCase(rng, `${pick(rng, harnessPrefixes)}${suffix}${ext}`);
    const family = randCase(rng, `${pick(rng, harnessPrefixes)}${ext}`);

    assert.equal(matchesPackFamily(title, family), true, `Expected match: ${title} vs ${family}`);
    assert.equal(isPackFamilyTitle(title, family), true, `Expected family title: ${title}`);

    const note = `${pick(rng, nonPackTitles)} (${i})`;
    assert.equal(matchesPackFamily(note, family), false, `False positive match: ${note}`);
    assert.equal(isPackFamilyTitle(note, family), false, `False positive title: ${note}`);
  }
});

test('fuzz: filterPackFamilySources preserves protected sandbox fixture (M6)', () => {
  const rng = makeRng(202);
  for (let i = 0; i < ITERATIONS; i++) {
    const fixture = {
      id: KB_TESTING_FIXTURE_SOURCE_ID,
      title: pick(rng, ['pack_agent_harness.txt', 'repo_knowledge_pack_part_aa.txt']),
    };
    const packMatch = {
      id: `src-${i}`,
      title: `pack_agent_harness_part_${String.fromCharCode(97 + (i % 26))}.txt`,
    };
    const filtered = filterPackFamilySources([fixture, packMatch], 'pack_agent_harness.txt');
    assert.equal(filtered.some((s) => s.id === KB_TESTING_FIXTURE_SOURCE_ID), false);
    assert.equal(filtered.some((s) => s.id === packMatch.id), true);
  }
});

test('fuzz: historical notebooks reject software packs with ROUTING_GUARD_VIOLATION', () => {
  const rng = makeRng(303);
  const histIds = [...HISTORICAL_NOTEBOOK_IDS];
  const swPrefixes = [
    'repo_knowledge_pack',
    'pack_agent_harness',
    'pack_ironledger',
    'pack_sigil',
    'pack_rewrite_labs',
    'pack_kb_sync',
    'pack_toolforge',
  ];
  const dirs = ['', 'C:\\dev\\kb-sync\\.nlm_pack\\', '/tmp/packs/', './staging/'];

  for (let i = 0; i < ITERATIONS; i++) {
    const nbId = pick(rng, histIds);
    const filename = randCase(rng, `${pick(rng, swPrefixes)}_part_${i}.txt`);
    const fullPath = `${pick(rng, dirs)}${filename}`;
    assert.throws(() => assertAllowedPackNotebook(nbId, fullPath, ''), /ROUTING_GUARD_VIOLATION/);
  }
});

test('fuzz: CLI metacharacters and invalid leases throw before spawnSync (F2 / M5)', () => {
  const rng = makeRng(404);
  const badChars = [';', '&', '|', '<', '>', '`', '$', '(', ')', '\r', '\n', '"', ' ', '\t'];
  const invalidLeaseChars = [' ', '/', '\\', '.', ':', ';', '@', '*'];

  for (let i = 0; i < ITERATIONS; i++) {
    const bad = `val${pick(rng, badChars)}tail${i}`;
    const validId = `src-${i}`;
    const lease = createSourceDeletionLease({
      notebookId: 'nb-123',
      sourceIds: [validId],
      reason: pick(rng, ['replacement', 'rollback']),
    });

    assert.throws(() => listNotebookSources('nlm', bad), /Unsafe NotebookLM notebook id/);
    assert.throws(() => listNotebookSources(bad, 'nb-123'), /Unsafe NotebookLM CLI/);
    assert.throws(() => deleteNotebookSource(bad, 'nb-123', validId, lease), /Unsafe NotebookLM CLI/);
    assert.throws(() => deleteNotebookSource('nlm', bad, validId, lease), /UNLEASED_SOURCE_DELETE/);
    assert.throws(
      () => deleteNotebookSource('nlm', 'nb-123', validId, { notebookId: 'nb-123', sourceIds: [validId], reason: 'replacement' }),
      /UNLEASED_SOURCE_DELETE/,
    );
    assert.throws(
      () => deleteNotebookSource('nlm', 'nb-123', validId, lease, { protectedSourceIds: [validId] }),
      /PROTECTED_SOURCE_DELETE/,
    );

    const badSourceId = `src${pick(rng, invalidLeaseChars)}${i}`;
    assert.throws(
      () => createSourceDeletionLease({ notebookId: 'nb-123', sourceIds: [badSourceId], reason: 'replacement' }),
      /INVALID_SOURCE_DELETE_LEASE/,
    );
    assert.throws(
      () => createSourceDeletionLease({ notebookId: 'nb-123', sourceIds: [validId], reason: `bad_${i}` }),
      /INVALID_SOURCE_DELETE_REASON/,
    );
  }
});

test('fuzz: 2-run cutover schedule preserves active copy, emits s8/s7 quarantine, and converges (F1)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'replace-gate-fuzz-'));
  const packFile = path.join(tmpDir, 'pack_ford_politics.txt');
  fs.writeFileSync(packFile, '# FILE COUNT: 2\nFord Politics Pack content\n', 'utf8');
  const rng = makeRng(505);
  const scenarios = ['clean', 's8_partial_cutover', 's7_orphan_rollback_fail'];

  try {
    for (let i = 0; i < 30; i++) {
      const nbId = '0caf6707-f8f2-4d2a-acd2-020acead55ba';
      const sources = new Map([['old-0', { id: 'old-0', title: 'pack_ford_politics.txt', status: 2 }]]);
      let nextSeq = 1;
      const run1Mode = pick(rng, scenarios);
      const quarantines = [];

      const makeHandlers = (mode) => {
        let currentRunNewId = null;
        return {
          runList: async () => [...sources.values()],
          runUpload: async () => {
            const id = `new-${nextSeq++}`;
            currentRunNewId = id;
            const initialStatus = mode === 's7_orphan_rollback_fail' ? 3 : 2;
            sources.set(id, { id, title: 'pack_ford_politics.txt', status: initialStatus });
            return { source_id: id };
          },
          runDelete: async (srcId, lease) => {
            assert.ok(lease && lease.sourceIds.includes(srcId), 'Delete must carry matching lease');
            if (mode === 's8_partial_cutover' && srcId.startsWith('old-')) {
              throw new Error(`simulated delete timeout for ${srcId}`);
            }
            if (mode === 's7_orphan_rollback_fail' && srcId === currentRunNewId) {
              throw new Error(`simulated rollback timeout for ${srcId}`);
            }
            if (currentRunNewId && mode !== 's7_orphan_rollback_fail') {
              assert.equal(sources.get(currentRunNewId)?.status, 2, 'Old source deleted before new source became ACTIVE');
            }
            sources.delete(srcId);
          },
          quarantineHandler: async (id, msg, details) => {
            quarantines.push({ id, msg, details });
          },
        };
      };

      const h1 = makeHandlers(run1Mode);
      if (run1Mode === 'clean') {
        const res1 = await replacePackFamilyAtomic({
          notebookId: nbId,
          packFiles: [packFile],
          expectedPartCount: 1,
          waitMs: 1,
          timeoutMs: 500,
          logInfo: () => {},
          logWarn: () => {},
          ...h1,
        });
        assert.equal(res1.success, true);
        assert.equal(quarantines.length, 0);
        assert.equal(sources.size, 1);
      } else {
        await assert.rejects(
          () => replacePackFamilyAtomic({
            notebookId: nbId,
            packFiles: [packFile],
            expectedPartCount: 1,
            waitMs: 1,
            timeoutMs: 500,
            logInfo: () => {},
            logWarn: () => {},
            ...h1,
          }),
          (err) => {
            if (run1Mode === 's8_partial_cutover') {
              assert.equal(err.quarantine?.code, 'PARTIAL_CUTOVER');
              assert.ok(err.remainingSourceIds.includes('old-0'));
            } else {
              assert.equal(err.quarantine?.code, 'ORPHAN_ROLLBACK_FAILED');
              assert.equal(err.failedRollbackSourceIds.length, 1);
            }
            return true;
          },
        );
        assert.equal(quarantines.length, 1);
        // NotebookNeverEmpty: at least 1 ACTIVE copy remains
        assert.ok([...sources.values()].some((s) => s.status === 2));
      }

      // Run 2 clean sweep must converge to exactly 1 ACTIVE copy
      const h2 = makeHandlers('clean');
      const res2 = await replacePackFamilyAtomic({
        notebookId: nbId,
        packFiles: [packFile],
        expectedPartCount: 1,
        waitMs: 1,
        timeoutMs: 500,
        logInfo: () => {},
        logWarn: () => {},
        ...h2,
      });
      assert.equal(res2.success, true);
      assert.equal(sources.size, 1);
      assert.equal([...sources.values()][0].status, 2);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('uploadAndReplacePack, replaceSinglePack, and hasPack:false forward quarantineHandler', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'replace-gate-qh-'));
  const packFile = path.join(tmpDir, 'pack_ford_politics.txt');
  fs.writeFileSync(packFile, '# FILE COUNT: 1\nContent\n', 'utf8');

  try {
    const q1 = [];
    await assert.rejects(
      () => uploadAndReplacePack({
        cli: 'nlm',
        notebookId: '0caf6707-f8f2-4d2a-acd2-020acead55ba',
        packFile,
        waitMs: 1,
        logInfo: () => {},
        logWarn: () => {},
        runList: async () => [],
        runUpload: () => { throw new Error('upload boom'); },
        quarantineHandler: async (id, msg, details) => { q1.push({ id, msg, details }); },
      }),
      /upload boom/,
    );
    assert.equal(q1.length, 1);
    assert.equal(q1[0].details.code, 'REPLACE_FAILED');

    const q2 = [];
    await assert.rejects(
      () => replaceSinglePack({
        notebookId: '0caf6707-f8f2-4d2a-acd2-020acead55ba',
        packFile,
        registry: { clusters: {} },
        waitMs: 1,
        logInfo: () => {},
        logWarn: () => {},
        runList: async () => [],
        runUpload: () => { throw new Error('single boom'); },
        quarantineHandler: async (id, msg, details) => { q2.push({ id, msg, details }); },
      }),
      /single boom/,
    );
    assert.equal(q2.length, 1);

    const q3 = [];
    const res3 = await replacePackFamilyAtomic({
      notebookId: 'c8360946-dbee-4a2c-b622-7f89b05695b0',
      packFiles: [],
      hasPack: false,
      logInfo: () => {},
      logWarn: () => {},
      runList: async () => [{ id: 'orphan-1', title: 'pack_cuba_claims.txt', status: 2 }],
      runDelete: async () => { throw new Error('delete denied'); },
      quarantineHandler: async (id, msg, details) => { q3.push({ id, msg, details }); },
    });
    assert.deepEqual(res3.failedOrphanIds, ['orphan-1']);
    assert.equal(q3.length, 1);
    assert.equal(q3[0].details.code, 'HAS_PACK_FALSE_ORPHAN_PURGE_FAILED');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
