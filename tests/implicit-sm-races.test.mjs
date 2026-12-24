import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadQuarantine } from '../scripts/pipeline/cluster-sync-runner.mjs';
import { replacePackFamilyAtomic } from '../scripts/nlm-pack-replace-gate.mjs';
import { GraphSyncQueue, createGraphSnapshot, createJsonFilePersistence } from '../modules/graph-sync/queue.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CLUSTER = pathToFileURL(path.join(REPO_ROOT, 'scripts/pipeline/cluster-sync-runner.mjs')).href;
const TX = pathToFileURL(path.join(REPO_ROOT, 'modules/trm/storage/transaction-manager.mjs')).href;
const INGEST = pathToFileURL(path.join(REPO_ROOT, 'scripts/notebooklm/ingest-nlm-runner.mjs')).href;
const ARTIFACT = pathToFileURL(path.join(REPO_ROOT, 'scripts/notebooklm/generate-kb-sync-artifact.mjs')).href;
const QUEUE = pathToFileURL(path.join(REPO_ROOT, 'modules/graph-sync/queue.mjs')).href;
const PID_LOCK = pathToFileURL(path.join(REPO_ROOT, 'core/pid-lock.mjs')).href;

function spawnNode(scriptPath, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stderr }));
  });
}

function writeWorker(dir, name, source) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, source);
  return file;
}

// Only a hang guard. On Windows a worker spends about 3s reading its own start time
// through PowerShell before it can lock, and longer on a busy machine.
async function waitForFile(file, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${file}`);
}

test('two processes recording different quarantine ids keep every entry', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-q-race-'));
  const qFile = path.join(tmp, 'quarantine.json');
  fs.writeFileSync(qFile, JSON.stringify({ quarantined: {} }));
  const worker = writeWorker(tmp, 'worker.mjs', `
    import { recordQuarantine } from ${JSON.stringify(CLUSTER)};
    const prefix = process.env.PREFIX;
    const file = process.env.Q;
    for (let i = 0; i < 40; i++) {
      recordQuarantine(prefix + '-' + i, prefix, 'err', file);
    }
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { PREFIX: 'daily', Q: qFile }),
    spawnNode(worker, { PREFIX: 'ops', Q: qFile }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = loadQuarantine(qFile);
  const ids = Object.keys(data.quarantined || {});
  const expected = [];
  for (let i = 0; i < 40; i++) expected.push(`daily-${i}`, `ops-${i}`);
  assert.equal(ids.length, 80, `lost update dropped ${80 - ids.length} quarantine ids`);
  for (const id of expected) {
    assert.ok(data.quarantined[id], `missing ${id}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('overlapping replacePackFamilyAtomic uploads once when the notebook lock is held', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-replace-lock-'));
  const lockPath = path.join(tmp, 'nb.lock');
  const packFile = path.join(tmp, 'pack_master_kb.txt');
  fs.writeFileSync(packFile, 'FILE COUNT: 1\n');
  let uploads = 0;
  const runUpload = async () => {
    uploads += 1;
    await new Promise((r) => setTimeout(r, 250));
    return { source_id: `fresh-${uploads}` };
  };
  let listCall = 0;
  const runList = async () => {
    listCall += 1;
    if (listCall <= 2) return [{ id: 'old-1', title: 'pack_master_kb.txt', status: 2 }];
    return [
      { id: 'old-1', title: 'pack_master_kb.txt', status: 2 },
      { id: `fresh-${uploads}`, title: 'pack_master_kb.txt', status: 2 },
    ];
  };
  const opts = {
    notebookId: '679b8bab-2d87-42cb-a726-6dc54c83acc2',
    packFiles: [packFile],
    expectedPartCount: 1,
    runList,
    runUpload,
    runDelete: async () => true,
    logInfo: () => {},
    logWarn: () => {},
    waitMs: 1,
    lockPath,
    lockTimeoutMs: 80,
  };
  const results = await Promise.allSettled([
    replacePackFamilyAtomic(opts),
    replacePackFamilyAtomic(opts),
  ]);
  const wins = results.filter((r) => r.status === 'fulfilled' && r.value?.success);
  const losses = results.filter((r) => r.status === 'rejected');
  assert.equal(uploads, 1, `both sweeps uploaded (${uploads})`);
  assert.equal(wins.length, 1);
  assert.equal(losses.length, 1);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('cluster telemetry merge keeps pack SHA and stamps FAILED when failed > 0', async () => {
  const { persistClusterTelemetry } = await import('../scripts/pipeline/cluster-sync-runner.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-status-'));
  const statusFile = path.join(tmp, '.sync-status.json');
  fs.writeFileSync(statusFile, JSON.stringify({ last_sync_pack_sha: 'abc123', status: 'SUCCESS' }));
  persistClusterTelemetry(
    { target: 'cluster_sync_ops', succeeded: 0, failed: 2, mode: 'ops', total: 2, results: [] },
    statusFile,
  );
  const after = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  assert.equal(after.last_sync_pack_sha, 'abc123');
  assert.equal(after.status, 'FAILED');
  assert.equal(after.failed, 2);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('wiki success stamp refuses to overwrite a FAILED cluster status', async () => {
  const { applyWikiSyncStatus } = await import('../scripts/sync-github-wiki.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-wiki-status-'));
  const statusFile = path.join(tmp, '.sync-status.json');
  fs.writeFileSync(statusFile, JSON.stringify({ last_sync_pack_sha: 'abc123', status: 'FAILED', failed: 2 }));
  applyWikiSyncStatus(statusFile);
  const after = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  assert.equal(after.status, 'FAILED');
  assert.equal(after.last_sync_pack_sha, 'abc123');
  assert.ok(after.last_sync_timestamp);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes demoting different cadence notebooks keep both entries', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-cadence-'));
  const cadencePath = path.join(tmp, 'cadence_state.json');
  fs.writeFileSync(cadencePath, JSON.stringify({ daily: { cadence: 'idle' }, master: { cadence: 'idle' } }));
  const worker = writeWorker(tmp, 'cadence-worker.mjs', `
    import { writeNotebookCadence } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'scripts/run-closed-loop-research-v2.mjs')).href)};
    writeNotebookCadence(process.env.FILE, process.env.NB, {
      cadence: 'PASSIVE_WEEKLY',
      last_source_delta_utc: '2026-01-01T00:00:00.000Z',
      consecutive_idle_days: 4
    });
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { FILE: cadencePath, NB: 'daily' }),
    spawnNode(worker, { FILE: cadencePath, NB: 'master' }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(cadencePath, 'utf8'));
  assert.equal(data.daily.cadence, 'PASSIVE_WEEKLY');
  assert.equal(data.master.cadence, 'PASSIVE_WEEKLY');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes cannot both hold the ingest lock', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-ingest-lock-'));
  const lockPath = path.join(tmp, '.nlm-sync.lock');
  const gate = path.join(tmp, 'go');
  const release = path.join(tmp, 'release');
  const worker = writeWorker(tmp, 'lock-worker.mjs', `
    import fs from 'node:fs';
    import { acquireIngestLock } from ${JSON.stringify(INGEST)};
    const gate = process.env.GATE;
    while (!fs.existsSync(gate)) {}
    const result = acquireIngestLock(process.env.LOCK);
    fs.writeFileSync(process.env.OUT, JSON.stringify(result));
    while (result.ok && !fs.existsSync(process.env.RELEASE)) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  `);
  const outA = path.join(tmp, 'a.json');
  const outB = path.join(tmp, 'b.json');
  const pA = spawnNode(worker, { GATE: gate, LOCK: lockPath, OUT: outA, RELEASE: release });
  const pB = spawnNode(worker, { GATE: gate, LOCK: lockPath, OUT: outB, RELEASE: release });
  try {
    fs.writeFileSync(gate, 'go');
    await Promise.all([waitForFile(outA), waitForFile(outB)]);
    const ra = JSON.parse(fs.readFileSync(outA, 'utf8'));
    const rb = JSON.parse(fs.readFileSync(outB, 'utf8'));
    const holders = [ra, rb].filter((r) => r.ok);
    const blocked = [ra, rb].filter((r) => !r.ok);
    assert.equal(holders.length, 1);
    assert.equal(blocked.length, 1);
    assert.match(blocked[0].error, /CONCURRENT_RUN_IN_PROGRESS/);
  } finally {
    fs.writeFileSync(release, 'go');
    const [a, b] = await Promise.all([pA, pB]);
    assert.equal(a.code, 0, a.stderr);
    assert.equal(b.code, 0, b.stderr);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('two processes reclaim one dead ingest lock', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-dead-ingest-lock-'));
  const lockPath = path.join(tmp, '.nlm-sync.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 9999999, ownerStartedAt: '0', createdAt: new Date().toISOString() }));
  const gate = path.join(tmp, 'go');
  const release = path.join(tmp, 'release');
  const worker = writeWorker(tmp, 'dead-lock-worker.mjs', `
    import fs from 'node:fs';
    import { acquireIngestLock } from ${JSON.stringify(INGEST)};
    while (!fs.existsSync(process.env.GATE)) {}
    const result = acquireIngestLock(process.env.LOCK);
    fs.writeFileSync(process.env.OUT, JSON.stringify({ ...result, pid: process.pid }));
    while (result.ok && !fs.existsSync(process.env.RELEASE)) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  `);
  const outA = path.join(tmp, 'a.json');
  const outB = path.join(tmp, 'b.json');
  const pA = spawnNode(worker, { GATE: gate, LOCK: lockPath, OUT: outA, RELEASE: release });
  const pB = spawnNode(worker, { GATE: gate, LOCK: lockPath, OUT: outB, RELEASE: release });
  try {
    fs.writeFileSync(gate, 'go');
    await Promise.all([waitForFile(outA), waitForFile(outB)]);
    const holders = [outA, outB].map((file) => JSON.parse(fs.readFileSync(file, 'utf8'))).filter((result) => result.ok);
    assert.equal(holders.length, 1);
    assert.equal(JSON.parse(fs.readFileSync(lockPath, 'utf8')).pid, holders[0].pid);
  } finally {
    fs.writeFileSync(release, 'go');
    const [a, b] = await Promise.all([pA, pB]);
    assert.equal(a.code, 0, a.stderr);
    assert.equal(b.code, 0, b.stderr);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('updateJsonLocked concurrent key writes keep both keys', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-json-lock-'));
  const file = path.join(tmp, 'state.json');
  fs.writeFileSync(file, JSON.stringify({}));
  const worker = writeWorker(tmp, 'json-worker.mjs', `
    import { updateJsonLocked } from ${JSON.stringify(TX)};
    const key = process.env.KEY;
    for (let i = 0; i < 30; i++) {
      updateJsonLocked(process.env.FILE, (data) => {
        data[key] = (data[key] || 0) + 1;
        return data;
      });
    }
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { FILE: file, KEY: 'daily' }),
    spawnNode(worker, { FILE: file, KEY: 'ops' }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.daily, 30);
  assert.equal(data.ops, 30);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('artifact telemetry merge keeps pack SHA and refuses SUCCESS over FAILED', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-artifact-status-'));
  const statusFile = path.join(tmp, '.sync-status.json');
  fs.writeFileSync(statusFile, JSON.stringify({ last_sync_pack_sha: 'abc123', status: 'SUCCESS' }));
  const cluster = writeWorker(tmp, 'cluster.mjs', `
    import { persistClusterTelemetry } from ${JSON.stringify(CLUSTER)};
    persistClusterTelemetry({ last_sync_pack_sha: 'abc123', failed: 2, status: 'FAILED' }, process.env.FILE);
  `);
  const artifact = writeWorker(tmp, 'artifact.mjs', `
    import { applyArtifactSyncStatus } from ${JSON.stringify(ARTIFACT)};
    applyArtifactSyncStatus(process.env.FILE, { file_count: 9 });
  `);
  const [a, b] = await Promise.all([
    spawnNode(cluster, { FILE: statusFile }),
    spawnNode(artifact, { FILE: statusFile }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  assert.equal(data.last_sync_pack_sha, 'abc123');
  assert.equal(data.status, 'FAILED');
  assert.equal(data.file_count, 9);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes enqueueing graph-sync items keep every item', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-graph-queue-'));
  const stateFile = path.join(tmp, 'state.json');
  const worker = writeWorker(tmp, 'queue-worker.mjs', `
    import { GraphSyncQueue, createJsonFilePersistence, createGraphSnapshot } from ${JSON.stringify(QUEUE)};
    const q = new GraphSyncQueue({ persistence: createJsonFilePersistence(process.env.FILE) });
    const prefix = process.env.PREFIX;
    for (let i = 0; i < 20; i++) {
      const sourceVersion = prefix + '-' + i;
      q.enqueue({
        sourceVersion,
        targetVersion: 'target',
        snapshot: createGraphSnapshot({
          sourceVersion,
          targetVersion: 'target',
          nodes: [{ id: prefix + i, kind: 'doc', path: prefix + '-' + i + '.md', hash: 'h' + i }],
          edges: [],
        }),
      });
    }
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { FILE: stateFile, PREFIX: 'daily' }),
    spawnNode(worker, { FILE: stateFile, PREFIX: 'ops' }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(data.items.length, 40, `lost update dropped ${40 - data.items.length} queue items`);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes do not inspect the same graph-sync item concurrently', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-graph-preflight-'));
  const stateFile = path.join(tmp, 'state.json');
  const releaseA = path.join(tmp, 'release-a');
  const startedA = path.join(tmp, 'started-a');
  const startedB = path.join(tmp, 'started-b');
  const resultA = path.join(tmp, 'result-a.json');
  const resultB = path.join(tmp, 'result-b.json');
  const snapshot = createGraphSnapshot({
    sourceVersion: 'source',
    targetVersion: 'target',
    nodes: [{ id: 'doc', kind: 'doc', path: 'doc.md', hash: 'hash' }],
    edges: [],
  });
  const seed = new GraphSyncQueue({ persistence: createJsonFilePersistence(stateFile) });
  const item = seed.enqueue({ sourceVersion: 'source', targetVersion: 'target', snapshot });
  const worker = writeWorker(tmp, 'preflight-worker.mjs', `
    import fs from 'node:fs';
    import { GraphSyncQueue, createJsonFilePersistence } from ${JSON.stringify(QUEUE)};
    import { ownProcessStartToken } from ${JSON.stringify(PID_LOCK)};
    const queue = new GraphSyncQueue({
      persistence: createJsonFilePersistence(process.env.FILE),
      preflightAdapter: {
        async inspect(item) {
          fs.writeFileSync(process.env.STARTED, JSON.stringify({ pid: process.pid, ownerStartedAt: ownProcessStartToken() }));
          if (process.env.WAIT === '1') {
            const deadline = Date.now() + 10000;
            while (!fs.existsSync(process.env.RELEASE) && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 5));
            }
            if (!fs.existsSync(process.env.RELEASE)) throw new Error('test release timed out');
          }
          return { observedSnapshot: item.snapshot };
        },
      },
    });
    const result = await queue.preflight(process.env.ID);
    fs.writeFileSync(process.env.RESULT, JSON.stringify(result));
  `);
  const env = { FILE: stateFile, ID: item.id };
  let a;
  let resultAData;
  let finalQueueState;
  try {
    a = spawnNode(worker, { ...env, STARTED: startedA, RELEASE: releaseA, RESULT: resultA, WAIT: '1' });
    await waitForFile(startedA);
    const inFlight = JSON.parse(fs.readFileSync(stateFile, 'utf8')).items[0];
    const started = JSON.parse(fs.readFileSync(startedA, 'utf8'));
    assert.equal(inFlight.preflightOwnerPid, started.pid);
    assert.equal(inFlight.preflightOwnerStartedAt, started.ownerStartedAt);
    assert.equal(inFlight.status, 'preflighting');
    const b = await spawnNode(worker, { ...env, STARTED: startedB, RELEASE: releaseA, RESULT: resultB, WAIT: '0' });
    assert.equal(b.code, 0, b.stderr);
    assert.equal(JSON.parse(fs.readFileSync(resultB, 'utf8')).status, 'preflighting');
    assert.equal(fs.existsSync(startedB), false, 'second process must not call the preflight adapter');
  } finally {
    fs.writeFileSync(releaseA, 'go');
    if (a) {
      const completedA = await a;
      assert.equal(completedA.code, 0, completedA.stderr);
      resultAData = JSON.parse(fs.readFileSync(resultA, 'utf8'));
      finalQueueState = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  assert.equal(resultAData.status, 'ready');
  assert.equal(finalQueueState.items[0].status, 'ready');
});

test('two processes updating different watchlist targets keep both baselines', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-watchlist-'));
  const file = path.join(tmp, 'watchlist.json');
  fs.writeFileSync(file, JSON.stringify({
    targets: [
      { target_id: 'daily', hash_baseline: 'old' },
      { target_id: 'ops', hash_baseline: 'old' },
    ],
    memory_alignment: { status: 'stale' },
  }));
  const worker = writeWorker(tmp, 'watch-worker.mjs', `
    import { updateJsonLocked } from ${JSON.stringify(TX)};
    updateJsonLocked(process.env.FILE, (config) => {
      const target = config.targets.find((t) => t.target_id === process.env.ID);
      target.hash_baseline = process.env.HASH;
      if (config.memory_alignment) config.memory_alignment.status = 'stable';
      config.last_monitored_at = process.env.ID;
      return config;
    });
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { FILE: file, ID: 'daily', HASH: 'daily-hash' }),
    spawnNode(worker, { FILE: file, ID: 'ops', HASH: 'ops-hash' }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.targets.find((t) => t.target_id === 'daily').hash_baseline, 'daily-hash');
  assert.equal(data.targets.find((t) => t.target_id === 'ops').hash_baseline, 'ops-hash');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('concurrent wiki receipt writes stay valid JSON', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-wiki-receipt-'));
  const file = path.join(tmp, '.wiki-sync-receipt.json');
  const worker = writeWorker(tmp, 'receipt-worker.mjs', `
    import { atomicWriteJson } from ${JSON.stringify(TX)};
    for (let i = 0; i < 20; i++) {
      atomicWriteJson(process.env.FILE, {
        repository: 'demo',
        remote_wiki_url: 'git@example.com:demo.wiki.git',
        remote_wiki_head: process.env.HEAD + '-' + i,
        verified_at: new Date().toISOString(),
        total_pages_published: 1,
        sync_status: 'SYNCHRONIZED',
      });
    }
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { FILE: file, HEAD: 'aaa' }),
    spawnNode(worker, { FILE: file, HEAD: 'bbb' }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.sync_status, 'SYNCHRONIZED');
  assert.match(data.remote_wiki_head, /^(aaa|bbb)-\d+$/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('syncRollingLedgers preserves lastSync and prior entry metadata on failure, and merges concurrent target updates', async () => {
  const { syncRollingLedgers } = await import(pathToFileURL(path.join(REPO_ROOT, 'scripts/pipeline/sync-rolling-ledgers.mjs')).href);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-rolling-race-'));
  const statePath = path.join(tmp, 'rolling-state.json');
  fs.writeFileSync(statePath, JSON.stringify({
    lastSync: '2026-12-01T00:00:00.000Z',
    entries: {
      a: { id: 'a', sourceTitle: 'A', targetNotebookId: 'nb-a', contentHash: 'hash-a', sourceId: 'src-a', status: 'SUCCESS' },
      b: { id: 'b', sourceTitle: 'B', targetNotebookId: 'nb-b', contentHash: 'hash-b', sourceId: 'src-b', status: 'SUCCESS' },
    },
  }));

  // 1. Failure must not stamp lastSync and must preserve sourceId / contentHash
  const missingFile = path.join(tmp, 'does-not-exist.md');
  const failRes = await syncRollingLedgers({
    statePath,
    targetLedger: 'a',
    mappings: [
      { id: 'a', sourceTitle: 'A', targetNotebookId: 'nb-a', localFilename: missingFile, drivePath: missingFile },
    ],
  });
  assert.equal(failRes.failed, 1);
  const afterFail = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(afterFail.lastSync, '2026-12-01T00:00:00.000Z');
  assert.equal(afterFail.entries.a.status, 'FAILED');
  assert.equal(afterFail.entries.a.sourceId, 'src-a');
  assert.equal(afterFail.entries.a.contentHash, 'hash-a');
  assert.equal(afterFail.entries.b.status, 'SUCCESS');

  // 2. Concurrent processes saving different entries via saveRollingLedgerState keep both updates
  const ROLLING = pathToFileURL(path.join(REPO_ROOT, 'scripts/pipeline/sync-rolling-ledgers.mjs')).href;
  const worker = writeWorker(tmp, 'rolling-worker.mjs', `
    import { saveRollingLedgerState } from ${JSON.stringify(ROLLING)};
    const id = process.env.LEDGER_ID;
    saveRollingLedgerState(process.env.STATE_PATH, {
      lastSync: new Date().toISOString(),
      entries: {
        [id]: { id, status: 'SUCCESS', sourceId: 'new-' + id },
      },
    });
  `);
  const [p1, p2] = await Promise.all([
    spawnNode(worker, { STATE_PATH: statePath, LEDGER_ID: 'a' }),
    spawnNode(worker, { STATE_PATH: statePath, LEDGER_ID: 'b' }),
  ]);
  assert.equal(p1.code, 0, p1.stderr);
  assert.equal(p2.code, 0, p2.stderr);
  const merged = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.equal(merged.entries.a.sourceId, 'new-a');
  assert.equal(merged.entries.b.sourceId, 'new-b');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('runGC skips without deleting generations or unlinking gc.lock when another live process holds it', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-gc-lock-'));
  const nlmDir = path.join(tmp, '.nlm_pack');
  const gensDir = path.join(nlmDir, 'generations');
  for (let i = 1; i <= 5; i++) {
    fs.mkdirSync(path.join(gensDir, `gen-${i}`), { recursive: true });
  }
  const lockPath = path.join(nlmDir, 'gc.lock');
  const heldFlag = path.join(tmp, 'held.flag');
  const releaseFlag = path.join(tmp, 'release.flag');

  const holder = writeWorker(tmp, 'gc-holder.mjs', `
    import fs from 'node:fs';
    import { acquireLock } from ${JSON.stringify(TX)};
    const lock = acquireLock(${JSON.stringify(lockPath)});
    fs.writeFileSync(${JSON.stringify(heldFlag)}, '1');
    const deadline = Date.now() + 5000;
    while (!fs.existsSync(${JSON.stringify(releaseFlag)}) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }
    lock.release();
  `);
  const gcRunner = writeWorker(tmp, 'gc-runner.mjs', `
    import { runGC } from ${JSON.stringify(pathToFileURL(path.join(REPO_ROOT, 'scripts/build-dag.mjs')).href)};
    runGC(${JSON.stringify(tmp)});
  `);

  const holderPromise = spawnNode(holder, {});
  await waitForFile(heldFlag);
  const gcRes = await spawnNode(gcRunner, {});
  assert.equal(gcRes.code, 0, gcRes.stderr);
  assert.equal(fs.existsSync(lockPath), true, 'runGC must not unlink another process lock');
  assert.equal(fs.readdirSync(gensDir).length, 5, 'runGC must not prune while locked');
  fs.writeFileSync(releaseFlag, '1');
  const holderRes = await holderPromise;
  assert.equal(holderRes.code, 0, holderRes.stderr);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes calling ingest saveReceipt for different keys keep both receipts', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-nlm-receipt-'));
  const receiptFile = path.join(tmp, '.nlm-sync-receipt.json');
  fs.writeFileSync(receiptFile, JSON.stringify({ receipts: {} }));
  const worker = writeWorker(tmp, 'nlm-receipt-worker.mjs', `
    import { saveReceipt } from ${JSON.stringify(INGEST)};
    const prefix = process.env.PREFIX;
    const target = process.env.RECEIPT;
    const state = { receipts: {} };
    for (let i = 0; i < 20; i++) {
      saveReceipt(state, prefix + '-' + i, { fileName: prefix + '-' + i + '.md', sourceId: 'src-' + i }, target);
    }
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { PREFIX: 'alpha', RECEIPT: receiptFile }),
    spawnNode(worker, { PREFIX: 'beta', RECEIPT: receiptFile }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const data = JSON.parse(fs.readFileSync(receiptFile, 'utf8'));
  const keys = Object.keys(data.receipts || {});
  assert.equal(keys.length, 40, `lost update dropped ${40 - keys.length} receipt keys`);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('two processes running executeGapTriage claim pending gaps exclusively without duplicating work', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-gap-race-'));
  const gapsPath = path.join(tmp, 'GAPS.md');
  const outputDir = path.join(tmp, 'rfcs');
  const dbPath = path.join(tmp, 'cache.db');
  fs.writeFileSync(gapsPath, [
    '# Gaps',
    '- [ ] [G-1] First Gap: Check first gap',
    '- [ ] [G-2] Second Gap: Check second gap',
  ].join('\n') + '\n');

  // Seed minimal SQLite cache schema expected by getDatabase
  const { getDatabase } = await import(pathToFileURL(path.join(REPO_ROOT, 'modules/cache/db-schema.mjs')).href);
  const db = getDatabase(dbPath);
  db.close();

  const GAP_ENGINE = pathToFileURL(path.join(REPO_ROOT, 'modules/trm/gap-triage-engine.mjs')).href;
  const outA = path.join(tmp, 'res-a.json');
  const outB = path.join(tmp, 'res-b.json');
  const worker = writeWorker(tmp, 'gap-worker.mjs', `
    import fs from 'node:fs';
    import { executeGapTriage } from ${JSON.stringify(GAP_ENGINE)};
    const res = await executeGapTriage({
      gapsFilePath: ${JSON.stringify(gapsPath)},
      outputDir: ${JSON.stringify(outputDir)},
      dbPath: ${JSON.stringify(dbPath)},
      noExpand: true,
      concurrency: 1,
    });
    fs.writeFileSync(process.env.OUT, JSON.stringify({ processed: res.processed }));
  `);
  const [a, b] = await Promise.all([
    spawnNode(worker, { OUT: outA }),
    spawnNode(worker, { OUT: outB }),
  ]);
  assert.equal(a.code, 0, a.stderr);
  assert.equal(b.code, 0, b.stderr);
  const countA = JSON.parse(fs.readFileSync(outA, 'utf8')).processed;
  const countB = JSON.parse(fs.readFileSync(outB, 'utf8')).processed;
  assert.equal(countA + countB, 2, `expected total processed 2 across both processes, got ${countA} + ${countB}`);
  const finalGaps = fs.readFileSync(gapsPath, 'utf8');
  assert.equal((finalGaps.match(/- \[\/\]/g) || []).length, 2);
  fs.rmSync(tmp, { recursive: true, force: true });
});
