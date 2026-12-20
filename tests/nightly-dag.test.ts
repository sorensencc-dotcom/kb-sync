import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runNightlyDag, evaluateNightlyDagStatus, NIGHTLY_STAGES, CATCHUP_STAGES } from '../modules/wiki/nightly-dag.ts';

function makeTempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-dag-test-'));
  const trmDir = path.join(dir, 'trm');
  fs.mkdirSync(trmDir, { recursive: true });
  fs.writeFileSync(path.join(trmDir, 'schedule-task-wrapper-TRM-Notebooklm-Chat-Archive.ps1'), '# stub\n', 'utf8');
  fs.writeFileSync(path.join(trmDir, 'schedule-task-wrapper-TRM-Notebooklm-Mine.ps1'), '# stub\n', 'utf8');
  return { dir, trmDir };
}

describe('nightly-dag', () => {
  it('runs all nightly stages in order, serializes NLM stages under .nlm.lock, and persists state', async () => {
    const { dir, trmDir } = makeTempWorkspace();
    try {
      const nlmLockPath = path.join(dir, '.nlm.lock');
      const lockPath = path.join(dir, '.pipeline.lock');
      const statePath = path.join(dir, '.nightly-dag-state.json');
      const calls: Array<{ cmd: string; args: string[]; nlmLockHeld: boolean }> = [];
      let wikiSkipLock: boolean | undefined;

      const state = await runNightlyDag({
        mode: 'nightly',
        repoRoot: dir,
        trmRoot: trmDir,
        lockPath,
        nlmLockPath,
        statePath,
        execCmd: (cmd, args) => {
          calls.push({ cmd, args, nlmLockHeld: fs.existsSync(nlmLockPath) });
          return { status: 0 };
        },
        runWikiPipeline: async (opts) => {
          wikiSkipLock = opts.skipLock;
          return { overall: 'LOCAL_ONLY', reasons: [] };
        },
      });

      assert.equal(state.overall, 'HEALTHY');
      assert.equal(wikiSkipLock, true);
      assert.deepEqual(Object.keys(state.stages), [...NIGHTLY_STAGES]);
      for (const s of NIGHTLY_STAGES) {
        assert.equal(state.stages[s].status, 'ok', `expected ${s} ok`);
      }
      // NLM lock was held during NLM stages and released afterwards
      const authCall = calls.find((c) => c.args.includes('--check-auth-only') || (c.cmd === 'nlm' && c.args.includes('--check')));
      assert.ok(authCall?.nlmLockHeld, 'expected .nlm.lock held during auth gate');
      const driftCall = calls.find((c) => c.args.includes('kb:drift'));
      assert.equal(driftCall?.nlmLockHeld, false, 'expected .nlm.lock released for non-NLM drift stage');
      assert.equal(fs.existsSync(lockPath), false);
      assert.equal(fs.existsSync(nlmLockPath), false);
      assert.equal(evaluateNightlyDagStatus(statePath)?.overall, 'HEALTHY');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('skips downstream NLM stages when pre-flight nlm_auth_gate fails, while still running local stages', async () => {
    const { dir, trmDir } = makeTempWorkspace();
    try {
      const state = await runNightlyDag({
        mode: 'nightly',
        repoRoot: dir,
        trmRoot: trmDir,
        execCmd: (cmd, args) => {
          if (args.includes('--check-auth-only') || (cmd === 'nlm' && args.includes('--check'))) return { status: 1 };
          return { status: 0 };
        },
        runWikiPipeline: async () => ({ overall: 'LOCAL_ONLY', reasons: [] }),
      });

      assert.equal(state.overall, 'FAILED');
      assert.equal(state.stages.nlm_auth_gate.status, 'failed');
      assert.equal(state.stages.nlm_nightly_ingest.status, 'skipped');
      assert.equal(state.stages.nlm_pack_count.status, 'skipped');
      assert.equal(state.stages.nlm_chat_inject.status, 'skipped');
      assert.equal(state.stages.trm_chat_archive.status, 'skipped');
      assert.equal(state.stages.drift_and_trm_triage.status, 'ok');
      assert.equal(state.stages.cleanup_and_roster.status, 'ok');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs catchup mode and supports --resume for already-completed stages', async () => {
    const { dir, trmDir } = makeTempWorkspace();
    try {
      let failCatchup = true;
      const first = await runNightlyDag({
        mode: 'catchup',
        repoRoot: dir,
        trmRoot: trmDir,
        execCmd: (_cmd, args) => {
          if (failCatchup && args.includes('--mode=catchup')) return { status: 1 };
          return { status: 0 };
        },
      });
      assert.equal(first.overall, 'FAILED');
      assert.deepEqual(Object.keys(first.stages), [...CATCHUP_STAGES]);
      assert.equal(first.stages.nlm_auth_gate.status, 'ok');
      assert.equal(first.stages.nlm_catchup.status, 'failed');

      failCatchup = false;
      const resumed = await runNightlyDag({
        mode: 'catchup',
        repoRoot: dir,
        trmRoot: trmDir,
        resume: true,
        execCmd: () => ({ status: 0 }),
      });
      assert.equal(resumed.overall, 'HEALTHY');
      assert.equal(resumed.stages.nlm_auth_gate.resumed, true);
      assert.equal(resumed.stages.nlm_catchup.status, 'ok');
      assert.equal(resumed.stages.trm_mine.status, 'ok');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('blocks concurrent runs when .pipeline.lock is held by a live PID', async () => {
    const { dir, trmDir } = makeTempWorkspace();
    try {
      const lockPath = path.join(dir, '.pipeline.lock');
      fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: Date.now() }), 'utf8');
      await assert.rejects(
        () => runNightlyDag({ mode: 'catchup', repoRoot: dir, trmRoot: trmDir, lockPath }),
        /PIPELINE_LOCKED/,
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
