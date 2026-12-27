/**
 * Unified state-machine DAG runner consolidating nightly \KB-SYNC\ and \TRM\
 * batch jobs into two coordinated schedules:
 *   - --mode=nightly (20:00): local staging/wiki pipeline + NLM auth gate + NLM ingest/pack-count/chat-inject + TRM chat-archive + drift/triage + cleanup
 *   - --mode=catchup (06:00): NLM auth gate + delta catchup + TRM mine
 *
 * Extends pipeline-runner.ts with:
 *   - `.pipeline.lock` outer DAG serialization (prevents overlapping nightly/catchup runs)
 *   - `.nlm.lock` rate-limit/auth lock around every NotebookLM-touching stage
 *   - `.nightly-dag-state.json` atomic stage receipts + resume support
 *   - Pre-flight `nlm_auth_gate` that skips downstream NLM stages on auth expiry
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { spawnResolvedCli } from '../../core/spawn-cli.mjs';
import { writeJsonAtomic } from './generated-ownership.mjs';
import { redactCredentialsInText } from './credential-redaction.mjs';
import {
  withFileLock,
  runPipeline,
  type StageRecord,
  type PipelineOptions,
} from './pipeline-runner.ts';

const __filename = fileURLToPath(import.meta.url);
const KB_SYNC_ROOT = path.resolve(path.dirname(__filename), '../..');
const IS_WIN = process.platform === 'win32';

export type DagMode = 'nightly' | 'catchup';

export const NIGHTLY_STAGES = [
  'preflight_git_janitor',
  'obsidian_stage_validate_ingest',
  'sentinel_heal',
  'wiki_pipeline',
  'nlm_auth_gate',
  'nlm_nightly_ingest',
  'nlm_pack_count',
  'nlm_chat_inject',
  'trm_chat_archive',
  'drift_and_trm_triage',
  'cleanup_and_roster',
] as const;

export const CATCHUP_STAGES = [
  'nlm_auth_gate',
  'nlm_catchup',
  'trm_mine',
] as const;

export type NightlyStageName = (typeof NIGHTLY_STAGES)[number] | (typeof CATCHUP_STAGES)[number];

export interface DagState {
  version: 1;
  mode: DagMode;
  run_id: string;
  started_at: string;
  finished_at?: string;
  overall: 'HEALTHY' | 'DEGRADED' | 'FAILED' | 'IN_PROGRESS';
  stages: Record<string, StageRecord>;
  reasons: string[];
}

export interface CommandResult {
  status: number;
  stdout?: string;
  stderr?: string;
}

export interface NightlyDagOptions {
  mode?: DagMode;
  repoRoot?: string;
  trmRoot?: string;
  statePath?: string;
  lockPath?: string;
  nlmLockPath?: string;
  nlmLockWaitMs?: number;
  publish?: boolean;
  resume?: boolean;
  dryRun?: boolean;
  skipTrm?: boolean;
  now?: () => number;
  execCmd?: (command: string, args: string[], cwd: string) => CommandResult;
  runWikiPipeline?: (opts: PipelineOptions) => Promise<{ overall: string; reasons: string[] }>;
}

function defaultExecCmd(command: string, args: string[], cwd: string): CommandResult {
  if (IS_WIN && (command === 'npm' || command === 'npx')) {
    const r = spawnResolvedCli(spawnSync, { cmd: `${command}.cmd`, args }, {
      cwd,
      encoding: 'utf8',
      stdio: 'inherit',
      windowsHide: true,
    });
    return { status: r.status ?? 1 };
  }
  const r = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: 'inherit',
    windowsHide: true,
  });
  return { status: r.status ?? 1 };
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function stagesForMode(mode: DagMode): readonly string[] {
  return mode === 'catchup' ? CATCHUP_STAGES : NIGHTLY_STAGES;
}

/**
 * Execute the unified nightly or catchup DAG under `.pipeline.lock` and `.nlm.lock`.
 */
export async function runNightlyDag(options: NightlyDagOptions = {}): Promise<DagState> {
  const mode: DagMode = options.mode ?? 'nightly';
  const repoRoot = path.resolve(options.repoRoot || KB_SYNC_ROOT);
  const trmRoot = path.resolve(options.trmRoot || 'C:\\dev\\trm');
  const statePath = path.resolve(options.statePath || path.join(repoRoot, '.nightly-dag-state.json'));
  const lockPath = path.resolve(options.lockPath || path.join(repoRoot, '.pipeline.lock'));
  const nlmLockPath = path.resolve(options.nlmLockPath || path.join(repoRoot, '.nlm.lock'));
  const nlmLockWaitMs = options.nlmLockWaitMs ?? 30 * 60 * 1000;
  const nowFn = options.now ?? Date.now;
  const execCmd = options.execCmd ?? defaultExecCmd;
  const runWiki = options.runWikiPipeline ?? runPipeline;
  const stageNames = stagesForMode(mode);

  return withFileLock(
    lockPath,
    async () => {
      const prev = options.resume ? readJson<DagState>(statePath) : null;
      const sameModePrev = prev && prev.mode === mode ? prev : null;
      const stamp = () => new Date(nowFn()).toISOString();

      const state: DagState = {
        version: 1,
        mode,
        run_id: `${stamp()}-${process.pid}`,
        started_at: stamp(),
        overall: 'IN_PROGRESS',
        stages: Object.fromEntries(stageNames.map((s) => [s, { status: 'not_run' } as StageRecord])),
        reasons: [],
      };
      const save = () => writeJsonAtomic(statePath, state);
      save();

      let nlmAuthOk = false;
      let nlmIngestOk = false;
      let anyFailed = false;
      let anyDegraded = false;

      const runCmd = (cmd: string, args: string[], cwd = repoRoot, allowFailure = false): string => {
        if (options.dryRun) return `[dry-run] ${cmd} ${args.join(' ')}`;
        const r = execCmd(cmd, args, cwd);
        if (r.status !== 0) {
          const msg = `${cmd} ${args.join(' ')} exited ${r.status}`;
          if (allowFailure) return `warning: ${msg}`;
          throw new Error(msg);
        }
        return `${cmd} ${args.join(' ')} ok`;
      };

      const runStage = async (
        name: string,
        opts: { nlm?: boolean; requiresNlmAuth?: boolean; requiresNlmIngest?: boolean; softFail?: boolean } ,
        fn: () => Promise<string> | string,
      ) => {
        if (options.resume && sameModePrev?.stages?.[name]?.status === 'ok') {
          state.stages[name] = { ...sameModePrev.stages[name], resumed: true };
          if (name === 'nlm_auth_gate') nlmAuthOk = true;
          if (name === 'nlm_nightly_ingest') nlmIngestOk = true;
          save();
          return;
        }
        if (opts.requiresNlmAuth && !nlmAuthOk) {
          state.stages[name] = { status: 'skipped', at: stamp(), detail: 'skipped: nlm_auth_gate did not pass' };
          anyDegraded = true;
          save();
          return;
        }
        if (opts.requiresNlmIngest && !nlmIngestOk) {
          state.stages[name] = { status: 'skipped', at: stamp(), detail: 'skipped: nlm_nightly_ingest did not pass' };
          anyDegraded = true;
          save();
          return;
        }
        try {
          const execBody = async () => fn();
          const detail = opts.nlm
            ? await withFileLock(nlmLockPath, execBody, {
                now: nowFn,
                waitTimeoutMs: nlmLockWaitMs,
                label: 'NLM_LOCKED',
              })
            : await execBody();
          state.stages[name] = { status: 'ok', at: stamp(), detail };
          if (name === 'nlm_auth_gate') nlmAuthOk = true;
          if (name === 'nlm_nightly_ingest') nlmIngestOk = true;
        } catch (err: any) {
          const msg = redactCredentialsInText(String(err?.message || err));
          if (opts.softFail) {
            state.stages[name] = { status: 'skipped', at: stamp(), detail: `soft-fail: ${msg}` };
            state.reasons.push(`${name}: ${msg}`);
            anyDegraded = true;
          } else {
            state.stages[name] = { status: 'failed', at: stamp(), error: msg };
            state.reasons.push(`${name}: ${msg}`);
            anyFailed = true;
          }
        }
        save();
      };

      if (mode === 'nightly') {
        await runStage('preflight_git_janitor', { softFail: true }, () => {
          const details: string[] = [];
          const janitor = path.join(repoRoot, 'scripts', 'invoke-process-janitor.ps1');
          if (fs.existsSync(janitor)) {
            details.push(runCmd('pwsh', ['-NoProfile', '-File', janitor, '-Apply'], repoRoot, true));
          }
          const gitPreflight = path.join(repoRoot, 'scripts', 'git-sync-preflight.ps1');
          if (fs.existsSync(gitPreflight)) {
            details.push(`preflight present (${path.basename(gitPreflight)})`);
          }
          return details.join('; ') || 'preflight ok';
        });

        await runStage('obsidian_stage_validate_ingest', {}, () => {
          const s1 = runCmd('npm', ['run', 'kb:sync:obsidian:incremental']);
          const s2 = runCmd('npm', ['run', 'wiki:validate-staging', '--', '--autoheal', '--json=./.validation-report.json']);
          const s3 = runCmd('npm', ['run', 'wiki:ingest:obsidian:offline']);
          return `${s1}; ${s2}; ${s3}`;
        });

        await runStage('sentinel_heal', { softFail: true }, () =>
          runCmd('npm', ['run', 'bot:kb:sentinel', '--', '--fix'], repoRoot, true),
        );

        await runStage('wiki_pipeline', {}, async () => {
          if (options.dryRun) return '[dry-run] pipeline-runner';
          const res = await runWiki({ repoRoot, publish: !!options.publish, skipLock: true });
          if (res.overall !== 'HEALTHY' && res.overall !== 'LOCAL_ONLY') {
            throw new Error(`wiki_pipeline overall=${res.overall}: ${res.reasons.join('; ')}`);
          }
          return `wiki_pipeline=${res.overall}`;
        });

        await runStage('nlm_auth_gate', { nlm: true }, () =>
          IS_WIN
            ? runCmd('nlm', ['login', '--check'])
            : runCmd('npm', ['run', 'kb:sync:notebooklm', '--', '--check-auth-only']),
        );

        await runStage('nlm_nightly_ingest', { nlm: true, requiresNlmAuth: true }, () =>
          runCmd('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(repoRoot, 'scripts', 'notebooklm', 'kb-sync-nightly.ps1')]),
        );

        await runStage('nlm_pack_count', { nlm: true, requiresNlmAuth: true, requiresNlmIngest: true, softFail: true }, () =>
          runCmd('npm', ['run', 'nlm:pack-count']),
        );

        await runStage('nlm_chat_inject', { nlm: true, requiresNlmAuth: true, requiresNlmIngest: true }, () =>
          runCmd('npm', ['run', 'nlm:chat:inject']),
        );

        await runStage('trm_chat_archive', { nlm: true, requiresNlmAuth: true, requiresNlmIngest: true, softFail: true }, () => {
          if (options.skipTrm) return 'skipped (--skip-trm)';
          const script = path.join(trmRoot, 'schedule-task-wrapper-TRM-Notebooklm-Chat-Archive.ps1');
          if (!fs.existsSync(script)) return `skipped (missing ${script})`;
          return runCmd('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], trmRoot);
        });

        await runStage('drift_and_trm_triage', { softFail: true }, () => {
          const d = runCmd('npm', ['run', 'kb:drift'], repoRoot, true);
          // Auto-resume promotion from backlog whenever active [ ] / [/] count drops below 15.
          const b = runCmd('npm', ['run', 'trm:backlog', '--', '--promote', '2', '--max-active', '15', '--apply'], repoRoot, true);
          const t = runCmd('npm', ['run', 'trm:triage', '--', '--provider=auto'], repoRoot, true);
          return `${d}; ${b}; ${t}`;
        });

        await runStage('cleanup_and_roster', { softFail: true }, () => {
          const c1 = runCmd('npm', ['run', 'wiki:cleanup-archives'], repoRoot, true);
          const c2 = runCmd('npm', ['run', 'logs:cleanup'], repoRoot, true);
          const roster = 'C:\\dev\\scripts\\generate-scheduled-tasks-roster.mjs';
          const c3 = fs.existsSync(roster) ? runCmd('node', [roster], repoRoot, true) : 'roster skipped';
          return `${c1}; ${c2}; ${c3}`;
        });
      } else {
        await runStage('nlm_auth_gate', { nlm: true }, () =>
          IS_WIN
            ? runCmd('nlm', ['login', '--check'])
            : runCmd('npm', ['run', 'kb:sync:notebooklm', '--', '--check-auth-only']),
        );

        await runStage('nlm_catchup', { nlm: true, requiresNlmAuth: true }, () =>
          runCmd('node', [path.join(repoRoot, 'scripts', 'pipeline', 'cluster-sync-runner.mjs'), '--mode=catchup', '--allow-stale-drive-guide']),
        );

        await runStage('trm_mine', { nlm: true, requiresNlmAuth: true, softFail: true }, () => {
          if (options.skipTrm) return 'skipped (--skip-trm)';
          const script = path.join(trmRoot, 'schedule-task-wrapper-TRM-Notebooklm-Mine.ps1');
          if (!fs.existsSync(script)) return `skipped (missing ${script})`;
          return runCmd('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-BatchSize', '4', '-MaxExecutionMinutes', '75'], trmRoot);
        });
      }

      state.overall = anyFailed ? 'FAILED' : anyDegraded ? 'DEGRADED' : 'HEALTHY';
      state.finished_at = stamp();
      save();
      return state;
    },
    { now: nowFn, label: 'PIPELINE_LOCKED' },
  );
}

export function evaluateNightlyDagStatus(statePath = path.join(KB_SYNC_ROOT, '.nightly-dag-state.json')): DagState | null {
  return readJson<DagState>(statePath);
}

if (process.argv[1] && process.argv[1].endsWith('nightly-dag.ts')) {
  const argv = process.argv.slice(2);
  const modeArg = argv.find((a) => a.startsWith('--mode='))?.split('=')[1];
  const mode: DagMode = modeArg === 'catchup' ? 'catchup' : 'nightly';
  const isStatus = argv.includes('--status');
  const isJson = argv.includes('--json');

  if (isStatus) {
    const state = evaluateNightlyDagStatus();
    if (!state) {
      console.log('[NIGHTLY-DAG] status=NO_RUN_RECORDED');
      process.exitCode = 1;
    } else {
      console.log(`[NIGHTLY-DAG] mode=${state.mode} overall=${state.overall} started=${state.started_at} finished=${state.finished_at ?? 'in-progress'}`);
      if (isJson) console.log(JSON.stringify(state, null, 2));
      process.exitCode = state.overall === 'HEALTHY' ? 0 : 1;
    }
  } else {
    runNightlyDag({
      mode,
      publish: argv.includes('--publish'),
      resume: argv.includes('--resume'),
      dryRun: argv.includes('--dry-run'),
      skipTrm: argv.includes('--skip-trm'),
    })
      .then((state) => {
        for (const [name, rec] of Object.entries(state.stages)) {
          console.log(`[NIGHTLY-DAG] ${name.padEnd(32)} ${rec.status}${rec.resumed ? ' (resumed)' : ''}${rec.error ? ` - ${rec.error}` : rec.detail ? ` - ${rec.detail}` : ''}`);
        }
        console.log(`[NIGHTLY-DAG] overall=${state.overall}`);
        if (isJson) console.log(JSON.stringify(state, null, 2));
        process.exitCode = state.overall === 'FAILED' ? 1 : 0;
      })
      .catch((err) => {
        console.error(`[NIGHTLY-DAG] FAILED: ${err?.message || err}`);
        process.exitCode = 1;
      });
  }
}
