import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../../core/atomic-write.mjs';
import { sleepSync } from '../../../core/sleep.mjs';
import { isPidAlive, isSameOwner, ownProcessStartToken, processStartToken } from '../../../core/pid-lock.mjs';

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

function processStartMs(pid) {
  if (process.platform !== 'win32') return null;
  const token = processStartToken(pid);
  if (!token) return null;
  // FILETIME: 100ns ticks since 1601-01-01.
  return Number(BigInt(token) / 10000n) - 11644473600000;
}

// Same owner still running? A failed lookup counts as running, so a live
// owner is never robbed; at worst a waiter times out.
function ownerStillRunning(info) {
  if (info.ownerStartedAt != null && info.ownerStartedAt !== '') {
    return isSameOwner(info.pid, info.ownerStartedAt);
  }
  if (!isPidAlive(info.pid)) return false;
  const startMs = processStartMs(info.pid);
  if (startMs != null && Number.isFinite(info.createdAt) && startMs > info.createdAt) return false;
  return true;
}

// 'wait' or 'reap' for the lock body we just read.
function judgeLock(raw, ageMs, staleTtlMs, confirmedLive) {
  const info = parseLockBody(raw);
  if (!info) return ageMs > staleTtlMs ? 'reap' : 'wait'; // unreadable, or mid-write by an older version
  if (!isPidAlive(info.pid)) return 'reap';
  if (ageMs <= staleTtlMs || confirmedLive.has(raw)) return 'wait';
  if (info.legacy) return 'reap'; // older version's lock: keep its old age rule
  if (ownerStillRunning(info)) {
    confirmedLive.add(raw);
    return 'wait';
  }
  return 'reap';
}

// Move the lock aside, and delete it only if it is still the body we judged.
function reapLock(lockPath, judgedRaw) {
  const aside = `${lockPath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.aside`;
  try {
    fs.renameSync(lockPath, aside);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  let movedRaw = null;
  try {
    movedRaw = fs.readFileSync(aside, 'utf8');
  } catch {}
  if (movedRaw !== judgedRaw) {
    // A new owner took the lock between our read and our move: put it back.
    try {
      fs.linkSync(aside, lockPath);
    } catch {}
  }
  try {
    fs.unlinkSync(aside);
  } catch {}
}

// Create the lock with its body already in it, so no run ever reads it empty.
function tryCreateLock(lockPath, body) {
  const temp = `${lockPath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(temp, body, { flag: 'wx' });
  try {
    fs.linkSync(temp, lockPath);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    // No hard links on this file system: fall back to a plain exclusive create.
    try {
      fs.writeFileSync(lockPath, body, { flag: 'wx' });
      return true;
    } catch (fallbackError) {
      if (fallbackError.code === 'EEXIST') return false;
      throw fallbackError;
    }
  } finally {
    try {
      fs.unlinkSync(temp);
    } catch {}
  }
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
      if (tryCreateLock(lockPath, body)) {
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
      if (judgeLock(raw, ageMs, staleTtlMs, confirmedLive) === 'reap') {
        reapLock(lockPath, raw);
        continue;
      }
    } catch {}
    sleepSync(25);
  }

  throw new Error(`Failed to acquire lock on ${lockPath} within ${timeoutMs}ms`);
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

function readJsonObject(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return {};
  }
}

export function createTransaction(runId, notebookId, sourceGeneration, options = {}) {
  const baseDir = options.baseDir || path.join(process.cwd(), '_kb-sync-staging', 'trm');
  const walPath = path.join(baseDir, 'transactions', `${runId}.wal.json`);
  const stagedMutations = {};
  const dryRun = Boolean(options.dryRun);

  return {
    stageMutation(table, mutation) {
      stagedMutations[table] ??= [];
      stagedMutations[table].push(mutation);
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
        const currentData = readJsonObject(destPath);
        for (const mutation of mutations) {
          const id = mutation.id || mutation.fact_id || mutation.key;
          if (id) currentData[id] = mutation;
        }
        atomicWriteJson(destPath, currentData);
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
