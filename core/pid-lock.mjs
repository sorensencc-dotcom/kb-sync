import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

let selfStartToken;

export function isPidAlive(pid) {
  const numericPid = Number(pid);
  if (!Number.isInteger(numericPid) || numericPid <= 0) return false;
  try {
    process.kill(numericPid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

// FILETIME and /proc start ticks do not fit the comparison as JSON numbers.
// options.timeoutMs caps the Windows PowerShell lookup (default 15s).
export function processStartToken(pid, options = {}) {
  const numericPid = Number(pid);
  if (!Number.isInteger(numericPid) || numericPid <= 0) return null;
  if (numericPid === process.pid && selfStartToken !== undefined) return selfStartToken;
  const token = readProcessStartToken(numericPid, options.timeoutMs);
  if (numericPid === process.pid) selfStartToken = token;
  return token;
}

export function ownProcessStartToken() {
  return processStartToken(process.pid);
}

// A missing token is an older lock. A failed lookup stays held rather than reaping a live owner.
export function isSameOwner(pid, startToken) {
  if (!isPidAlive(pid)) return false;
  if (startToken == null || startToken === '') return true;
  const observed = processStartToken(pid);
  if (observed == null) return true;
  return observed === String(startToken);
}

function readProcessStartToken(pid, timeoutMs) {
  try {
    if (process.platform === 'win32') return windowsStartToken(pid, timeoutMs);
    if (process.platform === 'linux') return linuxStartToken(pid);
    if (process.platform === 'darwin') return darwinStartToken(pid);
  } catch {
    return null;
  }
  return null;
}

function windowsStartToken(pid, timeoutMs = 15000) {
  const out = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToFileTimeUtc()`],
    { encoding: 'utf8', windowsHide: true, timeout: timeoutMs },
  ).trim();
  return /^\d+$/.test(out) ? out : null;
}

function linuxStartToken(pid) {
  const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
  // proc stat field 22 is starttime, the first field that stays fixed for this process.
  const starttime = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
  return starttime || null;
}

function darwinStartToken(pid) {
  const out = execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
    encoding: 'utf8',
    timeout: 5000,
  }).trim();
  return out || null;
}

// Only one reaper at a time may check a lock and delete it. Runs only create a
// lock when its path is empty, so while a reaper holds this guard nothing can
// swap the lock between the reaper's check and its delete. Without the guard,
// two reapers of the same dead lock could delete a new owner's lock.
const REAP_GUARD_STALE_MS = 10_000;

function takeReapGuard(lockPath) {
  const guardPath = `${lockPath}.reap`;
  const body = JSON.stringify({ pid: process.pid, createdAt: Date.now(), nonce: Math.random().toString(36).slice(2) });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(guardPath, body, { flag: 'wx' });
      return {
        release() {
          try {
            if (fs.readFileSync(guardPath, 'utf8') === body) fs.unlinkSync(guardPath);
          } catch {}
        },
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    // A guard is held for microseconds, so one whose owner is gone, or that is
    // older than REAP_GUARD_STALE_MS, was left by a reaper that died mid-check.
    let raw;
    let ageMs;
    try {
      raw = fs.readFileSync(guardPath, 'utf8');
      ageMs = Date.now() - fs.statSync(guardPath).mtimeMs;
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    let owner = null;
    try {
      owner = JSON.parse(raw);
    } catch {}
    const ownerGone = owner && typeof owner === 'object' ? !isPidAlive(owner.pid) : ageMs > 1000;
    if (!ownerGone && ageMs <= REAP_GUARD_STALE_MS) return null;
    try {
      if (fs.readFileSync(guardPath, 'utf8') === raw) fs.unlinkSync(guardPath);
    } catch {}
  }
  return null;
}

// Delete the lock only if it still holds the body the caller judged dead.
// Returns 'removed', 'changed' (a new owner holds it), 'missing', or 'busy'
// (another reaper is checking it; try again shortly).
export function removeLockIfUnchanged(lockPath, judgedRaw) {
  const guard = takeReapGuard(lockPath);
  if (!guard) return 'busy';
  try {
    let current;
    try {
      current = fs.readFileSync(lockPath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return 'missing';
      throw error;
    }
    if (current !== judgedRaw) return 'changed';
    fs.unlinkSync(lockPath);
    return 'removed';
  } finally {
    guard.release();
  }
}

// A lock is created in one write, so an empty body is one being written now.
const EMPTY_LOCK_GRACE_MS = 5_000;

function parseLockOwner(raw) {
  const text = raw.trim();
  // Older shared locks hold a bare pid with no start token.
  if (/^\d+$/.test(text)) return { pid: Number(text) };
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

// Remove the lock if its recorded owner is gone. A live owner's lock is kept.
// Returns { state: 'live' | 'removed' | 'missing' | 'busy', ... }.
export function removeDeadLockFile(lockPath) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let raw;
    let ageMs;
    try {
      raw = fs.readFileSync(lockPath, 'utf8');
      ageMs = Date.now() - fs.statSync(lockPath).mtimeMs;
    } catch (error) {
      if (error.code === 'ENOENT') return { state: 'missing' };
      throw error;
    }
    const owner = parseLockOwner(raw);
    if (owner && isSameOwner(owner.pid, owner.ownerStartedAt)) {
      return { state: 'live', pid: owner.pid, createdAt: owner.createdAt ?? null };
    }
    if (raw === '' && ageMs < EMPTY_LOCK_GRACE_MS) {
      return { state: 'live', pid: null, createdAt: null };
    }
    const result = removeLockIfUnchanged(lockPath, raw);
    if (result === 'missing') return { state: 'missing' };
    if (result === 'busy') return { state: 'busy' };
    if (result === 'removed') {
      return { state: 'removed', pid: owner?.pid ?? null, pidAlive: isPidAlive(owner?.pid) };
    }
    // 'changed': a new owner took the lock after our read; judge it again.
  }
  return { state: 'busy' };
}
