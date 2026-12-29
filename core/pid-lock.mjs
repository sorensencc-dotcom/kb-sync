import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { CLI_MAX_BUFFER } from './spawn-cli.mjs';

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
    { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: CLI_MAX_BUFFER },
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
    windowsHide: true,
    maxBuffer: CLI_MAX_BUFFER,
  }).trim();
  return out || null;
}

// Create a lock (or reap guard) with its body already in it, so no run ever
// reads it empty or half-written: write a temp file, then hard-link it into
// place, which fails if the path exists. Returns false when the path is taken.
export function createLockFile(lockPath, body) {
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

// A body that is empty or not yet parseable and younger than this is one being
// written now (only the no-hard-link fallback or an older version writes in two
// steps), so it is kept.
const WRITE_GRACE_MS = 5_000;

// Only one reaper at a time may check a lock and delete it. Runs only create a
// lock when its path is empty, so while a reaper holds this guard nothing can
// swap the lock between the reaper's check and its delete. Without the guard,
// two reapers of the same dead lock could delete a new owner's lock.
// A guard is only cleared once its owner is gone, never because it is old, so
// a reaper that pauses mid-check keeps it.
function guardBody() {
  const body = { pid: process.pid, createdAt: Date.now(), nonce: crypto.randomBytes(6).toString('hex') };
  // Windows needs a PowerShell call for its start token, so a Windows guard
  // names only its pid.
  if (process.platform !== 'win32') {
    const token = ownProcessStartToken();
    if (token) body.ownerStartedAt = token;
  }
  return JSON.stringify(body);
}

function takeReapGuard(lockPath) {
  const guardPath = `${lockPath}.reap`;
  const body = guardBody();
  for (let attempt = 0; attempt < 2; attempt++) {
    if (createLockFile(guardPath, body)) {
      return {
        release() {
          try {
            if (fs.readFileSync(guardPath, 'utf8') === body) fs.unlinkSync(guardPath);
          } catch {}
        },
      };
    }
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
    const ownerGone = owner && typeof owner === 'object'
      ? !isSameOwner(owner.pid, owner.ownerStartedAt)
      : ageMs > WRITE_GRACE_MS;
    if (!ownerGone) return null;
    // Left by a reaper that died mid-check.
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
    if (!owner && ageMs < WRITE_GRACE_MS) {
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
