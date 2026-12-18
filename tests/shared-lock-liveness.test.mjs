import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { acquireLock, updateJsonLocked } from '../modules/trm/storage/transaction-manager.mjs';
import { removeLockIfUnchanged } from '../core/pid-lock.mjs';
import { reapStaleLock } from '../scripts/reconciler/stale-lock-sweeper.mjs';
import { acquireIngestLock } from '../scripts/notebooklm/ingest-nlm-runner.mjs';

const TX_URL = new URL('../modules/trm/storage/transaction-manager.mjs', import.meta.url).href;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function age(filePath, ms) {
  const past = new Date(Date.now() - ms);
  fs.utimesSync(filePath, past, past);
}

// A separate process that takes the lock, says "held", and releases on any stdin.
async function startHolder(lockPath) {
  const script = `
    const { acquireLock } = await import(${JSON.stringify(TX_URL)});
    const lock = acquireLock(${JSON.stringify(lockPath)});
    process.stdout.write('held\\n');
    process.stdin.once('data', () => { lock.release(); process.exit(0); });
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.stdout.once('data', resolve);
  });
  return {
    pid: child.pid,
    async release() {
      child.stdin.write('go\n');
      await new Promise((resolve) => child.once('exit', resolve));
    },
  };
}

async function deadPid() {
  const child = spawn(process.execPath, ['-e', '']);
  await new Promise((resolve) => child.once('exit', resolve));
  return child.pid;
}

test('a lock held past the stale TTL by a live process is not taken over', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const holder = await startHolder(lockPath);
  try {
    age(lockPath, 120_000);
    assert.throws(() => acquireLock(lockPath, { timeoutMs: 300, staleTtlMs: 30_000 }), /Failed to acquire lock/);
    assert.ok(fs.existsSync(lockPath), 'live holder keeps its lock');
  } finally {
    await holder.release();
  }
  assert.equal(fs.existsSync(lockPath), false);
  acquireLock(lockPath, { timeoutMs: 500 }).release();
});

test('a lock whose owner has exited is taken at once, whatever its age', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'x' }));
  const lock = acquireLock(lockPath, { timeoutMs: 500, staleTtlMs: 30_000 });
  assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).pid, process.pid);
  lock.release();
});

test('a reused pid does not keep a dead owner\'s lock', { skip: process.platform === 'win32' }, async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  // The pid is running (this process), but the start token is another process's.
  fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, ownerStartedAt: '1', createdAt: Date.now(), nonce: 'x' }));
  age(lockPath, 60_000);
  const lock = acquireLock(lockPath, { timeoutMs: 500, staleTtlMs: 30_000 });
  lock.release();
});

test('release never removes a lock that another run holds', (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const lock = acquireLock(lockPath, { timeoutMs: 500 });
  const other = JSON.stringify({ pid: process.pid, createdAt: Date.now(), nonce: 'someone-else' });
  fs.writeFileSync(lockPath, other);
  lock.release();
  assert.equal(fs.readFileSync(lockPath, 'utf8'), other);
});

test('the lock file names its owner from the moment it exists', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const dir = path.dirname(lockPath);
  const probeSrc = path.join(dir, 'link-probe-src');
  const probeDst = path.join(dir, 'link-probe-dst');
  fs.writeFileSync(probeSrc, '');
  try {
    fs.linkSync(probeSrc, probeDst);
  } catch (err) {
    if (err?.code === 'EPERM' || err?.code === 'EACCES') {
      t.skip(`hardlinks blocked by sandbox (${err.code})`);
      return;
    }
    throw err;
  } finally {
    try { fs.unlinkSync(probeDst); } catch {}
    try { fs.unlinkSync(probeSrc); } catch {}
  }

  // A second process reads the lock path in a tight loop while this one takes
  // and releases the lock; it must never see an empty or half-written body.
  const reader = `
    const fs = await import('node:fs');
    let reads = 0, bad = 0;
    process.stdout.write('ready\\n');
    const end = Date.now() + 1500;
    while (Date.now() < end) {
      let raw;
      try { raw = fs.readFileSync(${JSON.stringify(lockPath)}, 'utf8'); } catch { continue; }
      reads++;
      try { if (!Number.isInteger(JSON.parse(raw).pid)) bad++; } catch { bad++; }
    }
    process.stdout.write(JSON.stringify({ reads, bad }));
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', reader], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const until = Date.now() + 1000;
  while (Date.now() < until) acquireLock(lockPath, { timeoutMs: 500 }).release();
  await new Promise((resolve) => child.once('exit', resolve));
  const { reads, bad } = JSON.parse(out.slice(out.indexOf('{')));
  assert.ok(reads > 0, 'the reader saw the lock at least once');
  assert.equal(bad, 0, `reader saw ${bad} empty or partial bodies in ${reads} reads`);

  const lock = acquireLock(lockPath, { timeoutMs: 500 });
  const body = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(body.pid, process.pid);
  assert.ok(Number.isFinite(body.createdAt));
  lock.release();
  const leftovers = fs.readdirSync(path.dirname(lockPath));
  assert.deepEqual(leftovers, [], 'no temp or reap-guard files left behind');
});

test('older bare-pid locks keep their old rules', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  fs.writeFileSync(lockPath, String(process.pid));
  assert.throws(() => acquireLock(lockPath, { timeoutMs: 150, staleTtlMs: 30_000 }), /Failed to acquire lock/);
  age(lockPath, 31_000);
  acquireLock(lockPath, { timeoutMs: 500, staleTtlMs: 30_000 }).release();

  fs.writeFileSync(lockPath, String(await deadPid()));
  acquireLock(lockPath, { timeoutMs: 500, staleTtlMs: 30_000 }).release();
});

test('the stale-lock sweeper leaves a live shared lock alone and reaps a dead one', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const holder = await startHolder(lockPath);
  try {
    // Past the sweeper's 15-minute max age: a live owner still keeps it.
    age(lockPath, 3_600_000);
    const result = reapStaleLock(lockPath);
    assert.equal(result.reaped, false);
    assert.equal(result.reason, 'ACTIVE_LOCK');
    assert.ok(fs.existsSync(lockPath));
  } finally {
    await holder.release();
  }
  fs.writeFileSync(lockPath, JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'x' }));
  assert.equal(reapStaleLock(lockPath).reaped, true);
  assert.equal(fs.existsSync(lockPath), false, 'the dead owner\'s lock is gone');
});

test('the sweeper leaves a lock being written and a live older-format lock alone', (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  fs.writeFileSync(lockPath, '');
  assert.equal(reapStaleLock(lockPath).reason, 'ACTIVE_LOCK');
  age(lockPath, 10_000);
  assert.equal(reapStaleLock(lockPath).reaped, true);

  // A half-written body gets the same few seconds.
  fs.writeFileSync(lockPath, '{"pid": 12');
  assert.equal(reapStaleLock(lockPath).reason, 'ACTIVE_LOCK');
  age(lockPath, 10_000);
  assert.equal(reapStaleLock(lockPath).reaped, true);

  fs.writeFileSync(lockPath, String(process.pid));
  age(lockPath, 3_600_000);
  assert.equal(reapStaleLock(lockPath).reason, 'ACTIVE_LOCK');
  assert.ok(fs.existsSync(lockPath));
});

test('a reaper deletes a lock only if it still holds the body judged dead', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const judged = JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'old' });
  const current = JSON.stringify({ pid: process.pid, createdAt: Date.now(), nonce: 'new' });
  fs.writeFileSync(lockPath, current);
  assert.equal(removeLockIfUnchanged(lockPath, judged), 'changed');
  assert.equal(fs.readFileSync(lockPath, 'utf8'), current);
  fs.writeFileSync(lockPath, judged);
  assert.equal(removeLockIfUnchanged(lockPath, judged), 'removed');
  assert.equal(fs.existsSync(lockPath), false);
});

test('one reaper at a time: a live reap guard makes others wait, a dead one is cleared', async (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const dead = JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'x' });
  fs.writeFileSync(lockPath, dead);
  fs.writeFileSync(`${lockPath}.reap`, JSON.stringify({ pid: process.pid, createdAt: Date.now(), nonce: 'g' }));
  assert.equal(removeLockIfUnchanged(lockPath, dead), 'busy');
  assert.throws(() => acquireLock(lockPath, { timeoutMs: 150 }), /Failed to acquire lock/);
  assert.equal(fs.readFileSync(lockPath, 'utf8'), dead);

  // A reaper that pauses mid-check keeps its guard however old it gets.
  age(`${lockPath}.reap`, 3_600_000);
  assert.equal(removeLockIfUnchanged(lockPath, dead), 'busy');

  fs.writeFileSync(`${lockPath}.reap`, JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'g' }));
  const lock = acquireLock(lockPath, { timeoutMs: 500 });
  assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).pid, process.pid);
  lock.release();
  assert.deepEqual(fs.readdirSync(path.dirname(lockPath)), []);
});

test('the ingest lock waits out another reaper instead of giving up after a few tries', async (t) => {
  const lockPath = path.join(tempDir(t), '.nlm-sync.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: await deadPid(), createdAt: new Date().toISOString() }));
  // Another process holds the reap guard for 400ms, far longer than 8 quick retries.
  const guardPath = `${lockPath}.reap`;
  const script = `
    const fs = await import('node:fs');
    fs.writeFileSync(${JSON.stringify(guardPath)}, JSON.stringify({ pid: process.pid, createdAt: Date.now(), nonce: 'g' }));
    process.stdout.write('held\\n');
    setTimeout(() => { fs.unlinkSync(${JSON.stringify(guardPath)}); process.exit(0); }, 400);
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const result = acquireIngestLock(lockPath);
  await new Promise((resolve) => child.once('exit', resolve));
  assert.equal(result.ok, true, result.error);
  assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).pid, process.pid);
});

test('writers holding the lock past a tiny stale TTL never lose an update', async (t) => {
  const filePath = path.join(tempDir(t), 'counter.json');
  const WRITERS = 4;
  const ROUNDS = 15;
  const script = `
    const { updateJsonLocked } = await import(${JSON.stringify(TX_URL)});
    const { sleepSync } = await import(${JSON.stringify(new URL('../core/sleep.mjs', import.meta.url).href)});
    for (let i = 0; i < ${ROUNDS}; i++) {
      updateJsonLocked(${JSON.stringify(filePath)}, (data) => {
        const n = data.n || 0;
        sleepSync(10);
        data.n = n + 1;
        return data;
      }, { timeoutMs: 20000, staleTtlMs: 1 });
    }
  `;
  await Promise.all(Array.from({ length: WRITERS }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer exited ${code}: ${stderr}`))));
  })));
  assert.equal(JSON.parse(fs.readFileSync(filePath, 'utf8')).n, WRITERS * ROUNDS);
  updateJsonLocked(filePath, (data) => data);
});
