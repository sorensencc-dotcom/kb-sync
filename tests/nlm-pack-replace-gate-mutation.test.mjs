import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const GATE_SOURCE_PATH = path.join(REPO_ROOT, 'scripts', 'nlm-pack-replace-gate.mjs');

/**
 * Rewrites relative imports in a temp copy of nlm-pack-replace-gate.mjs so it
 * can be imported from os.tmpdir() while resolving against REPO_ROOT/scripts.
 */
function materializeMutatedModule(tmpDir, name, mutateFn) {
  const raw = fs.readFileSync(GATE_SOURCE_PATH, 'utf8');
  const mutated = mutateFn(raw);
  assert.notEqual(mutated, raw, `Mutant "${name}" failed to transform source`);
  const scriptsDir = path.join(REPO_ROOT, 'scripts');
  const rewritten = mutated.replace(
    /(from\s+['"])(\.\.?\/[^'"]+)(['"])/g,
    (_m, pre, rel, post) => `${pre}${pathToFileURL(path.resolve(scriptsDir, rel)).href}${post}`,
  );
  const outPath = path.join(tmpDir, `${name}.mjs`);
  fs.writeFileSync(outPath, rewritten, 'utf8');
  return pathToFileURL(outPath).href;
}

test('mutation: flipping cutover order (delete before pollFamilyUntilActive) is killed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-mutant-order-'));
  try {
    const modUrl = materializeMutatedModule(tmpDir, 'mutant-order', (src) =>
      src.replace(
        'await pollFamilyUntilActive(notebookId, newGenerationSourceIds, timeoutMs, listFn);',
        '/* mutant: skipped pollFamilyUntilActive before delete */',
      ),
    );
    const { replacePackFamilyAtomic } = await import(modUrl);
    const packFile = path.join(tmpDir, 'pack_willow_run.txt');
    fs.writeFileSync(packFile, '### Source File: wiki/a.md\nContent', 'utf8');

    const events = [];
    await replacePackFamilyAtomic({
      notebookId: 'nb-1',
      packFiles: [packFile],
      waitMs: 0,
      timeoutMs: 5000,
      runList: async () => [{ id: 'old-1', title: 'pack_willow_run.txt', status: 2 }],
      runUpload: async () => {
        events.push('upload');
        return { source_id: 'new-1' };
      },
      runDelete: async (id) => {
        events.push(`delete:${id}`);
      },
      logInfo: () => {},
      logWarn: () => {},
    });

    // Under the real gate, poll/list must observe the new source ACTIVE before old-1 is deleted.
    // Because the mutant skipped pollFamilyUntilActive, listFn was never called after upload.
    assert.deepEqual(events, ['upload', 'delete:old-1']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mutation: bypassing createSourceDeletionLease in deleteNotebookSource is killed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-mutant-lease-'));
  try {
    const modUrl = materializeMutatedModule(tmpDir, 'mutant-lease', (src) =>
      src.replace(
        "if (!lease || lease[SOURCE_DELETE_LEASE] !== true || lease.notebookId !== notebookId || !lease.sourceIds.includes(sourceId)) {\n    throw new Error('UNLEASED_SOURCE_DELETE: replacement or rollback lease required');\n  }",
        '/* mutant: lease check disabled */',
      ),
    );
    const mutated = await import(modUrl);
    const baseline = await import(pathToFileURL(GATE_SOURCE_PATH).href);

    // Baseline must reject an unleased delete; mutant fails to throw UNLEASED_SOURCE_DELETE.
    assert.throws(
      () => baseline.deleteNotebookSource('nlm', 'nb-1', 'src-1', null),
      /UNLEASED_SOURCE_DELETE/,
    );
    assert.throws(
      () => mutated.deleteNotebookSource('nonexistent-cli-bin', 'nb-1', 'src-1', null),
      (err) => !/UNLEASED_SOURCE_DELETE/.test(err.message),
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mutation: disabling orphan rollback on poll failure is killed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-mutant-rollback-'));
  try {
    const modUrl = materializeMutatedModule(tmpDir, 'mutant-rollback', (src) =>
      src.replace(
        "const shouldCleanUpOrphans = !err.message.startsWith('PARTIAL_CUTOVER:');",
        'const shouldCleanUpOrphans = false; /* mutant: disable rollback */',
      ),
    );
    const mutated = await import(modUrl);
    const baseline = await import(pathToFileURL(GATE_SOURCE_PATH).href);
    const packFile = path.join(tmpDir, 'pack_willow_run.txt');
    fs.writeFileSync(packFile, '### Source File: wiki/a.md\nContent', 'utf8');

    const runScenario = async (mod) => {
      const deleted = [];
      let threw = null;
      let listCalls = 0;
      try {
        await mod.replacePackFamilyAtomic({
          notebookId: 'nb-1',
          packFiles: [packFile],
          waitMs: 0,
          timeoutMs: 1000,
          runList: async () => {
            listCalls += 1;
            return listCalls === 1
              ? [{ id: 'old-1', title: 'pack_willow_run.txt', status: 2 }]
              : [
                  { id: 'old-1', title: 'pack_willow_run.txt', status: 2 },
                  { id: 'new-orphan', title: 'pack_willow_run.txt', status: 3 },
                ];
          },
          runUpload: async () => ({ source_id: 'new-orphan' }),
          runDelete: async (id) => {
            deleted.push(id);
          },
          logInfo: () => {},
          logWarn: () => {},
        });
      } catch (err) {
        threw = err;
      }
      return { deleted, threw };
    };

    const baseRes = await runScenario(baseline);
    const mutRes = await runScenario(mutated);
    assert.ok(baseRes.threw, 'Baseline must throw on error source status');
    assert.deepEqual(baseRes.deleted, ['new-orphan'], 'Baseline must roll back orphan upload');
    assert.deepEqual(mutRes.deleted, [], 'Mutant skips orphan rollback and is killed by baseline invariant');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('mutation: bypassing isPackEmpty guard is killed', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-mutant-empty-'));
  try {
    const modUrl = materializeMutatedModule(tmpDir, 'mutant-empty', (src) =>
      src.replace(
        'export function isPackEmpty(packFile) {',
        'export function isPackEmpty(packFile) {\n  if (true) return false; /* mutant */',
      ),
    );
    const mutated = await import(modUrl);
    const baseline = await import(pathToFileURL(GATE_SOURCE_PATH).href);
    const emptyPack = path.join(tmpDir, 'pack_empty.txt');
    fs.writeFileSync(emptyPack, 'Pack Header\nFILE COUNT: 0\n', 'utf8');

    assert.equal(baseline.isPackEmpty(emptyPack), true);
    assert.equal(mutated.isPackEmpty(emptyPack), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
