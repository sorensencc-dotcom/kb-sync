import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { acquireLock, updateJsonLocked } from '../modules/trm/storage/transaction-manager.mjs';
import { reapStaleLock } from '../scripts/reconciler/stale-lock-sweeper.mjs';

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

test('the lock file names its owner from the moment it exists', (t) => {
  const lockPath = path.join(tempDir(t), 'state.json.lock');
  const lock = acquireLock(lockPath, { timeoutMs: 500 });
  const body = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(body.pid, process.pid);
  assert.ok(Number.isFinite(body.createdAt));
  lock.release();
  const leftovers = fs.readdirSync(path.dirname(lockPath));
  assert.deepEqual(leftovers, [], 'no temp or aside files left behind');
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
    const result = reapStaleLock(lockPath);
    assert.equal(result.reaped, false);
    assert.equal(result.reason, 'ACTIVE_LOCK');
    assert.ok(fs.existsSync(lockPath));
  } finally {
    await holder.release();
  }
  fs.writeFileSync(lockPath, JSON.stringify({ pid: await deadPid(), createdAt: Date.now(), nonce: 'x' }));
  assert.equal(reapStaleLock(lockPath).reaped, true);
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
