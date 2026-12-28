import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATCHUP_STAGES, NIGHTLY_STAGES, runNightlyDag, stagesForMode } from '../modules/wiki/nightly-dag.ts';
import { BRIDGE_NLM_CALLS, resolveBridgeTimeoutMs, resolveGroundingPrompt } from '../scripts/notebooklm/verify-grounding-gate.mjs';
import { acquireIngestLock } from '../scripts/notebooklm/ingest-nlm-runner.mjs';
import { clusterSyncExitCode, loadRuntimeContract, resolveExpectedPartCount } from '../scripts/pipeline/cluster-sync-runner.mjs';
import { verifyPathContainment } from '../modules/wiki/gated-climb-repair.mjs';
import { deriveRepoWikiUrl, isForeignSidebarFragment, sanitizeSidebarContent } from '../modules/wiki/fleet-wiki-reconciler.ts';
import { LocalProvider } from '../modules/obsidian/providers/localProvider.ts';

test('nightly-dag: stagesForMode returns nightly and catchup stages', () => {
  assert.deepEqual(stagesForMode('nightly'), NIGHTLY_STAGES);
  assert.deepEqual(stagesForMode('catchup'), CATCHUP_STAGES);
  assert.ok(NIGHTLY_STAGES.length > 0);
});

test('verify-grounding-gate: resolves bridge timeout and grounding prompt', () => {
  assert.equal(BRIDGE_NLM_CALLS, 2);
  assert.ok(resolveBridgeTimeoutMs({ NLM_BRIDGE_TIMEOUT_MS: '60000' }) >= 60000);
  const prompt = resolveGroundingPrompt('nb-123');
  assert.ok(typeof prompt === 'string' && prompt.length > 10);
});

test('ingest-nlm-runner: acquireIngestLock acquires and releases lock without REST client', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nlm-lock-'));
  try {
    const lockPath = path.join(dir, '.nlm.lock');
    const lock = acquireIngestLock(lockPath);
    assert.equal(lock.ok, true);
    assert.ok(fs.existsSync(lockPath));
    const contested = acquireIngestLock(lockPath);
    assert.equal(contested.ok, false);
    fs.rmSync(lockPath, { force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cluster-sync-runner: loads runtime contract, part counts, and exit codes', () => {
  const contract = loadRuntimeContract();
  assert.ok(contract && typeof contract === 'object');
  assert.equal(resolveExpectedPartCount({ expected_parts: 3 }, ['a.txt']), 3);
  assert.equal(clusterSyncExitCode({ failed: 0, quarantined: 0 }), 0);
  assert.equal(clusterSyncExitCode({ failed: 1, quarantined: 0 }), 1);
});

test('gated-climb-repair & fleet-wiki-reconciler: enforce path containment and sidebar hygiene', () => {
  const base = path.resolve(os.tmpdir(), 'vault-base');
  const inside = path.join(base, 'concepts', 'a.md');
  assert.equal(verifyPathContainment(base, inside), inside);
  assert.throws(() => verifyPathContainment(base, path.resolve(base, '..', 'escape.md')));

  assert.match(deriveRepoWikiUrl('C:/dev/kb-sync', 'kb-sync'), /kb-sync\.wiki\.git$/);
  assert.equal(typeof isForeignSidebarFragment('[[Home]]', 'kb-sync'), 'boolean');
  const sanitized = sanitizeSidebarContent('- [[Home]]\n', new Set(['Home']), { repoName: 'kb-sync' });
  assert.equal(typeof sanitized.content, 'string');
});

test('shell scripts: dialect-aware nlm args and staged raw sources header', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');
  const nlmIngest = fs.readFileSync(path.join(repoRoot, 'modules', 'notebooklm', 'ingest-notebooklm.sh'), 'utf8');
  assert.match(nlmIngest, /NLM_DIALECT/);
  const obsIngest = fs.readFileSync(path.join(repoRoot, 'modules', 'obsidian', 'ingest-obsidian.sh'), 'utf8');
  assert.match(obsIngest, /Raw Sources Staged|raw sources/i);
});

test('nightly-dag: runNightlyDag gates downstream NLM stages when nlm_auth_gate fails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dag-gate-'));
  try {
    const statePath = path.join(dir, '.nightly-dag-state.json');
    const lockPath = path.join(dir, '.pipeline.lock');
    const nlmLockPath = path.join(dir, '.nlm.lock');
    const ran = [];
    const state = await runNightlyDag({
      mode: 'nightly',
      repoRoot: dir,
      trmRoot: dir,
      statePath,
      lockPath,
      nlmLockPath,
      execCmd: (command, args) => {
        const joined = `${command} ${args.join(' ')}`;
        ran.push(joined);
        if (joined.includes('nlm') && joined.includes('auth')) {
          return { exitCode: 1, error: 'auth failed' };
        }
        return { exitCode: 0 };
      },
      runWikiPipeline: async () => ({ overall: 'PASS', reasons: [] }),
    });
    assert.equal(state.stages.nlm_auth_gate.status, 'failed');
    assert.ok(!ran.some((c) => c.includes('sync:ops')), 'Downstream NLM stage must be gated when auth fails');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('LocalProvider: disables undici headers/body timeout and blocks non-loopback endpoints by default', () => {
  const p = new LocalProvider();
  assert.equal(p.name, 'local');
  assert.equal(process.env.UNDICI_HEADERS_TIMEOUT, '0');
  assert.equal(process.env.UNDICI_BODY_TIMEOUT, '0');
  assert.throws(() => new LocalProvider('http://remote-host.invalid:11434/v1'), /loopback|remote/i);
});
