import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  acquireLock,
  atomicWriteJson,
  createTransaction,
  OptimisticLockConflictError,
  readFileWithHash,
  sha256Content,
  writeFileIfUnchanged,
} from '../../modules/trm/storage/transaction-manager.mjs';

test('acquireLock auto-evicts stale lockfile after TTL', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-lock-test-'));
  const lockFile = path.join(tmpDir, 'test.lock');
  fs.writeFileSync(lockFile, 'stale');
  const pastTime = new Date(Date.now() - 35000);
  fs.utimesSync(lockFile, pastTime, pastTime);

  const lock = acquireLock(lockFile, { timeoutMs: 1000, staleTtlMs: 30000 });
  assert.ok(lock);
  lock.release();
  assert.equal(fs.existsSync(lockFile), false);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('atomicWriteJson writes valid json with a lock-safe rename path', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-write-test-'));
  const target = path.join(tmpDir, 'state.json');

  atomicWriteJson(target, { ok: true });

  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), { ok: true });
  assert.equal(fs.readdirSync(tmpDir).some((name) => name.includes('.tmp')), false);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createTransaction aborts on generation mismatch', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-tx-test-'));
  const tx = createTransaction('run-1', 'nb-1', 2, { baseDir: tmpDir });
  tx.stageMutation('settled_facts', { id: 'F1', fact_id: 'F1', status: 'SETTLED' });

  const committed = tx.commitTransaction(3);

  assert.equal(committed, false);
  assert.equal(fs.existsSync(path.join(tmpDir, 'settled_facts.json')), false);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('createTransaction normalizes fact_id/key/gap_id to id at stageMutation boundary', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-tx-norm-'));
  try {
    const tx = createTransaction('run-2', 'nb-1', 1, { baseDir: tmpDir });
    tx.stageMutation('settled_facts', { fact_id: 'F-BOUNDARY', status: 'SETTLED' });
    tx.stageMutation('settled_facts', { key: 'K-BOUNDARY', status: 'SETTLED' });
    const committed = tx.commitTransaction(1);
    assert.equal(committed, true);
    const saved = JSON.parse(fs.readFileSync(path.join(tmpDir, 'settled_facts.json'), 'utf8'));
    assert.equal(saved['F-BOUNDARY'].id, 'F-BOUNDARY');
    assert.equal(saved['K-BOUNDARY'].id, 'K-BOUNDARY');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('writeFileIfUnchanged enforces create-only (null) and SHA-256 CAS on updates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-cas-test-'));
  const notePath = path.join(tmpDir, 'note.md');
  try {
    assert.deepEqual(readFileWithHash(notePath), { exists: false, content: null, sha256: null });

    // Create-only succeeds when file does not exist.
    const created = writeFileIfUnchanged(notePath, '# v1\n', null);
    assert.equal(created.written, true);
    assert.equal(created.previousSha256, null);
    assert.equal(created.sha256, sha256Content('# v1\n'));

    // Create-only fails closed if file already exists, preserving contents.
    assert.throws(
      () => writeFileIfUnchanged(notePath, '# clobber\n', null),
      (err) => err instanceof OptimisticLockConflictError && err.code === 'ERR_OPTIMISTIC_LOCK_CONFLICT' && err.actualSha256 === created.sha256
    );
    assert.equal(fs.readFileSync(notePath, 'utf8'), '# v1\n');

    // Update succeeds when expectedSha256 matches readFileWithHash.
    const snap = readFileWithHash(notePath);
    assert.equal(snap.exists, true);
    const updated = writeFileIfUnchanged(notePath, '# v2\n', snap.sha256);
    assert.equal(updated.previousSha256, snap.sha256);
    assert.equal(fs.readFileSync(notePath, 'utf8'), '# v2\n');

    // External human edit between read and write causes conflict without clobbering.
    fs.writeFileSync(notePath, '# human edit in Obsidian\n', 'utf8');
    assert.throws(
      () => writeFileIfUnchanged(notePath, '# stale agent write\n', updated.sha256),
      (err) => err instanceof OptimisticLockConflictError && err.expectedSha256 === updated.sha256
    );
    assert.equal(fs.readFileSync(notePath, 'utf8'), '# human edit in Obsidian\n');

    // External deletion causes conflict against non-null expectedSha256.
    const beforeDelete = readFileWithHash(notePath);
    fs.unlinkSync(notePath);
    assert.throws(
      () => writeFileIfUnchanged(notePath, '# resurrect\n', beforeDelete.sha256),
      (err) => err instanceof OptimisticLockConflictError && err.actualSha256 === null
    );
    assert.equal(fs.existsSync(notePath), false);

    // Rejects malformed expectedSha256.
    assert.throws(() => writeFileIfUnchanged(notePath, '# bad\n', 'not-a-sha'), TypeError);
    assert.throws(() => writeFileIfUnchanged(notePath, '# bad\n', undefined), TypeError);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
