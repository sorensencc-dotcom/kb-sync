import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../../core/atomic-write.mjs';
import { sleepSync } from '../../../core/sleep.mjs';
import {
  createLockFile,
  isPidAlive,
  isSameOwner,
  ownProcessStartToken,
  processStartToken,
  removeLockIfUnchanged,
} from '../../../core/pid-lock.mjs';

// The lock body names its owner, in the format core/pid-lock.mjs reads, so the
// stale-lock sweeper and other runs can tell a live holder from a dead one.
// A lock is only taken over when its owner is gone: never because it is old.
// See kb-sync PR 209 review: the old age-only takeover handed live locks on.
function lockBody() {
  const body = {
    pid: process.pid,
    createdAt: Date.now(),
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  // Windows needs a PowerShell call for its start token, so a Windows owner
  // writes none and is checked by its start time against createdAt instead.
  if (process.platform !== 'win32') {
    const token = ownProcessStartToken();
    if (token) body.ownerStartedAt = token;
  }
  return JSON.stringify(body);
}

function parseLockBody(raw) {
  const text = String(raw).trim();
  if (/^\d+$/.test(text)) return { legacy: true, pid: Number(text) };
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && Number.isInteger(parsed.pid)) return parsed;
  } catch {}
  return null;
}

// The PowerShell lookup is capped by the caller's remaining wait. With no time
// left it is skipped, which counts as a live owner, so the waiter times out.
function processStartMs(pid, timeoutMs) {
  if (process.platform !== 'win32') return null;
  if (!(timeoutMs > 0)) return null;
  const token = processStartToken(pid, { timeoutMs: Math.min(15000, timeoutMs) });
  if (!token) return null;
  // FILETIME: 100ns ticks since 1601-01-01.
  return Number(BigInt(token) / 10000n) - 11644473600000;
}

// Same owner still running? A failed lookup counts as running, so a live
// owner is never robbed; at worst a waiter times out.
function ownerStillRunning(info, remainingMs) {
  if (info.ownerStartedAt != null && info.ownerStartedAt !== '') {
    return isSameOwner(info.pid, info.ownerStartedAt);
  }
  if (!isPidAlive(info.pid)) return false;
  const startMs = processStartMs(info.pid, remainingMs);
  if (startMs != null && Number.isFinite(info.createdAt) && startMs > info.createdAt) return false;
  return true;
}

// 'wait' or 'reap' for the lock body we just read. The dead-pid check runs on
// every poll; the slower owner-identity check runs once per lock body.
function judgeLock(raw, ageMs, staleTtlMs, confirmedLive, remainingMs) {
  const info = parseLockBody(raw);
  if (!info) return ageMs > staleTtlMs ? 'reap' : 'wait'; // unreadable, or mid-write by an older version
  if (!isPidAlive(info.pid)) return 'reap';
  if (ageMs <= staleTtlMs || confirmedLive.has(raw)) return 'wait';
  if (info.legacy) return 'reap'; // older version's lock: keep its old age rule
  if (ownerStillRunning(info, remainingMs)) {
    confirmedLive.add(raw);
    return 'wait';
  }
  return 'reap';
}

export function acquireLock(lockPath, options = {}) {
  const timeoutMs = options.timeoutMs ?? 5000;
  // Age after which a lock whose pid is still running has its owner checked
  // (start token or start time). It is never taken from a live owner.
  const staleTtlMs = options.staleTtlMs ?? 30000;
  const start = Date.now();
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  const body = lockBody();
  const confirmedLive = new Set();

  while (Date.now() - start < timeoutMs) {
    try {
      if (createLockFile(lockPath, body)) {
        let released = false;
        return {
          release() {
            if (released) return;
            released = true;
            try {
              // Only remove our own lock, never one another run holds now.
              if (fs.readFileSync(lockPath, 'utf8') === body) fs.unlinkSync(lockPath);
            } catch {}
          },
        };
      }
      let raw;
      let ageMs;
      try {
        raw = fs.readFileSync(lockPath, 'utf8');
        ageMs = Date.now() - fs.statSync(lockPath).mtimeMs;
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      const remainingMs = timeoutMs - (Date.now() - start);
      if (judgeLock(raw, ageMs, staleTtlMs, confirmedLive, remainingMs) === 'reap') {
        // Deletes it only if it still holds the body judged above, one reaper at a time.
        if (removeLockIfUnchanged(lockPath, raw) !== 'busy') continue;
      }
    } catch {}
    sleepSync(25);
  }

  throw new Error(`Failed to acquire lock on ${lockPath} within ${timeoutMs}ms`);
}

export class OptimisticLockConflictError extends Error {
  constructor(filePath, expectedSha256, actualSha256) {
    const exp = expectedSha256 === null ? '<absent>' : expectedSha256.slice(0, 12);
    const act = actualSha256 === null ? '<absent>' : actualSha256.slice(0, 12);
    super(`Optimistic lock conflict on ${filePath}: expected ${exp}, found ${act}`);
    this.name = 'OptimisticLockConflictError';
    this.code = 'ERR_OPTIMISTIC_LOCK_CONFLICT';
    this.filePath = filePath;
    this.expectedSha256 = expectedSha256;
    this.actualSha256 = actualSha256;
  }
}

export function sha256Content(content) {
  if (Buffer.isBuffer(content)) {
    return crypto.createHash('sha256').update(content).digest('hex');
  }
  return crypto.createHash('sha256').update(String(content ?? ''), 'utf8').digest('hex');
}

export function readFileWithHash(filePath) {
  try {
    const raw = fs.readFileSync(filePath);
    return {
      exists: true,
      content: raw.toString('utf8'),
      sha256: crypto.createHash('sha256').update(raw).digest('hex'),
    };
  } catch (err) {
    if (err.code === 'ENOENT') return { exists: false, content: null, sha256: null };
    throw err;
  }
}

/**
 * Optimistic compare-and-swap text/Markdown write guarded by SHA-256 and a per-file lock.
 * Pass `expectedSha256 = null` for create-only writes, or the 64-char hex SHA-256 read
 * earlier to fail closed if an external editor (e.g. Obsidian) modified the file in between.
 */
export function writeFileIfUnchanged(filePath, contents, expectedSha256, options = {}) {
  if (expectedSha256 !== null && (typeof expectedSha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(expectedSha256))) {
    throw new TypeError('expectedSha256 must be a 64-char hex SHA-256 string or null');
  }
  const normalizedExpected = expectedSha256 === null ? null : expectedSha256.toLowerCase();
  const lock = acquireLock(`${filePath}.lock`, options);
  try {
    let actualSha256 = null;
    try {
      const existing = fs.readFileSync(filePath);
      actualSha256 = crypto.createHash('sha256').update(existing).digest('hex');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    if (actualSha256 !== normalizedExpected) {
      throw new OptimisticLockConflictError(filePath, normalizedExpected, actualSha256);
    }
    writeFileAtomic(filePath, contents);
    return {
      written: true,
      path: filePath,
      previousSha256: actualSha256,
      sha256: sha256Content(contents),
    };
  } finally {
    lock.release();
  }
}

export function atomicWriteJson(filePath, data) {
  const lock = acquireLock(`${filePath}.lock`);
  try {
    writeFileAtomic(filePath, `${JSON.stringify(data, null, 2)}\n`);
  } finally {
    lock.release();
  }
}

export function updateJsonLocked(filePath, mutator, options = {}) {
  const lock = acquireLock(`${filePath}.lock`, options);
  try {
    let data = {};
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed;
    } catch (err) {
      if (options.throwOnReadError) throw err;
    }
    const next = mutator(data);
    if (next === undefined && options.skipWriteOnUndefined) return undefined;
    const out = next === undefined ? data : next;
    writeFileAtomic(filePath, `${JSON.stringify(out, null, 2)}\n`);
    return out;
  } finally {
    lock.release();
  }
}

function normalizeMutationKey(mutation) {
  if (!mutation || typeof mutation !== 'object') return null;
  return mutation.id || mutation.fact_id || mutation.key || mutation.gap_id || null;
}

export function createTransaction(runId, notebookId, sourceGeneration, options = {}) {
  const baseDir = options.baseDir || path.join(process.cwd(), '_kb-sync-staging', 'trm');
  const walPath = path.join(baseDir, 'transactions', `${runId}.wal.json`);
  const stagedMutations = {};
  const dryRun = Boolean(options.dryRun);

  return {
    stageMutation(table, mutation) {
      stagedMutations[table] ??= [];
      const canonicalId = normalizeMutationKey(mutation);
      const normalized = canonicalId && !mutation.id
        ? { ...mutation, id: canonicalId }
        : mutation;
      stagedMutations[table].push(normalized);
      if (!dryRun) {
        atomicWriteJson(walPath, { runId, notebookId, sourceGeneration, stagedMutations });
      }
    },

    commitTransaction(currentGeneration) {
      if (dryRun) return true;
      if (currentGeneration !== sourceGeneration) {
        this.rollback();
        return false;
      }

      for (const [table, mutations] of Object.entries(stagedMutations)) {
        const destPath = path.join(baseDir, `${table}.json`);
        updateJsonLocked(destPath, (currentData) => {
          for (const mutation of mutations) {
            if (mutation?.id) currentData[mutation.id] = mutation;
          }
        }, { throwOnReadError: fs.existsSync(destPath) });
      }

      this.rollback();
      return true;
    },

    rollback() {
      if (!dryRun) {
        try {
          fs.unlinkSync(walPath);
        } catch {}
      }
    },
  };
}
