import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from '../../../core/atomic-write.mjs';
import { sleepSync } from '../../../core/sleep.mjs';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function acquireLock(lockPath, options = {}) {
  const timeoutMs = options.timeoutMs ?? 5000;
  const staleTtlMs = options.staleTtlMs ?? 30000;
  const start = Date.now();
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  while (Date.now() - start < timeoutMs) {
    try {
      if (fs.existsSync(lockPath)) {
        let shouldReclaim = false;
        try {
          const ownerPid = Number.parseInt(fs.readFileSync(lockPath, 'utf8').trim(), 10);
          if (Number.isInteger(ownerPid) && ownerPid > 0) {
            shouldReclaim = !isPidAlive(ownerPid);
          } else {
            const stat = fs.statSync(lockPath);
            shouldReclaim = Date.now() - stat.mtimeMs > staleTtlMs;
          }
        } catch {
          try {
            const stat = fs.statSync(lockPath);
            shouldReclaim = Date.now() - stat.mtimeMs > staleTtlMs;
          } catch {}
        }
        if (shouldReclaim) {
          try {
            fs.unlinkSync(lockPath);
          } catch {}
        }
      }
      fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' });
      return {
        release() {
          try {
            fs.unlinkSync(lockPath);
          } catch {}
        },
      };
    } catch {
      sleepSync(25);
    }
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
