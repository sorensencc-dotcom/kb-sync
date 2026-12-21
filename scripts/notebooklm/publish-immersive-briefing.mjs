#!/usr/bin/env node
/**
 * Opt-in NotebookLM Studio briefing publisher via `nlm` v0.20.1+.
 *
 * Supports `--type audio|video|infographic`:
 *   - `audio` (default): creates Immersive Audio, downloads `.m4a` and/or `.mp4` (`--video`)
 *   - `video`: creates Video Overview, downloads `.mp4`
 *   - `infographic`: creates Infographic, downloads `.png`
 *
 * Polls `nlm studio status --artifact-id` until ready, then optionally
 * fetches/enables the direct artifact share link (`--share` / `--share-public`).
 */

import { publish } from './social-creation.mjs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sleepSync } from '../../core/sleep.mjs';
import { spawnResolvedCli } from '../../core/spawn-cli.mjs';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(__filename, '../../../');
const DEFAULT_NOTEBOOK_ID = 'a641e129-9eaf-4960-b7df-5a2b81420e51'; // Personal Morning Briefings
const DEFAULT_OUT_DIR = path.join(REPO_ROOT, '_integration', 'audio-briefings');
const VALID_TYPES = new Set(['audio', 'video', 'infographic']);
const VALID_MINUTES = new Set([5, 10, 20, 30, 40]);

function printUsage() {
  console.log(`Usage: node publish-immersive-briefing.mjs [options]

Common Options:
  --social-brand <rewrite-labs|cast-iron-charlie>  Consume one queued topic of --type
  --alternate  Scheduled CIC slot, skip while awaiting approval
  --resume <artifact-id>  Recover an existing manual artifact
  --type <audio|video|infographic>  Artifact type (default: audio)
  --notebook <id>         Notebook UUID or alias (default: ${DEFAULT_NOTEBOOK_ID})
  --focus <text>          Optional focus prompt / creative direction
  --out-dir <path>        Output directory (default: _integration/audio-briefings)
  --share                 Print direct artifact share URL via 'nlm share status --artifact-id'
  --share-public          Enable public link and print direct artifact share URL
  --profile <name>        Optional nlm profile
  --poll-seconds <n>      Status poll interval in seconds (default: 15)
  --timeout-seconds <n>   Max wait for generation in seconds (default: 1200)
  --dry-run               Print commands without executing
  --help                  Show this help

Social runs:
  Set NOTEBOOK_SOCIAL_DRIVE_DIR to override the synced bridge root.
  Queue order determines age. Torque owns topic-queue.json and reconciles markers.
  Use --dry-run to preview a slot. Social runs never change sharing permissions.
  A pending job takes precedence over the requested slot. Rerun to finish it.
  If a create response was lost, check Studio before using --notebook <id>
  --resume <artifact-id> to attach the confirmed artifact. Never retry blindly.
  Keep creation.sqlite in _integration/audio-briefings across runs.
  Scheduled CIC runs wait for ready manifests to leave the brand folder.
  Only enable tasks after Torque checks both pilots and Chris approves drafts.

Audio Options (--type audio):
  --minutes <5|10|20|30|40>  Target Immersive Audio duration (default: 5)
  --archetype <id>        Immersive show archetype (e.g. news_brief, logistics_hotline)
  --show-json <val>       Show spec JSON string or @file.json
  --video                 Also download visualizer .mp4 via 'nlm download audio --video'
  --no-audio              Skip .m4a download (use with --video to fetch .mp4 only)
  --shows                 List AI-suggested Immersive shows for the notebook and exit

Video Options (--type video):
  --format <fmt>          explainer, brief, cinematic, short (default: explainer)
  --style <style>         auto_select, custom, classic, whiteboard, kawaii, anime,
                          watercolor, retro_print, heritage, paper_craft (default: auto_select)
  --style-prompt <text>   Custom visual style prompt

Infographic Options (--type infographic):
  --orientation <orient>  landscape, portrait, square (default: landscape)
  --detail <level>        concise, standard, detailed (default: standard)
  --style <style>         auto_select, sketch_note, professional, bento_grid, editorial,
                          instructional, bricks, clay, anime, kawaii, scientific (default: auto_select)`);
}

function parseArgs(argv) {
  const opts = {
    type: 'audio',
    notebook: DEFAULT_NOTEBOOK_ID,
    minutes: 5,
    archetype: null,
    showJson: null,
    focus: null,
    format: 'explainer',
    style: 'auto_select',
    stylePrompt: null,
    orientation: 'landscape',
    detail: 'standard',
    outDir: DEFAULT_OUT_DIR,
    audio: true,
    video: false,
    share: false,
    sharePublic: false,
    shows: false,
    profile: null,
    pollSeconds: 15,
    timeoutSeconds: 1200,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--social-brand') opts.brand = next();
    else if (arg === '--alternate') opts.alternate = true;
    else if (arg === '--resume') opts.resume = next();
    else if (arg === '--type' || arg === '-t') opts.type = next();
    else if (arg === '--notebook' || arg === '-n') opts.notebook = next();
    else if (arg === '--minutes' || arg === '-m') opts.minutes = Number(next());
    else if (arg === '--archetype') opts.archetype = next();
    else if (arg === '--show-json') opts.showJson = next();
    else if (arg === '--focus') opts.focus = next();
    else if (arg === '--format' || arg === '-f') opts.format = next();
    else if (arg === '--style' || arg === '-s') opts.style = next();
    else if (arg === '--style-prompt') opts.stylePrompt = next();
    else if (arg === '--orientation') opts.orientation = next();
    else if (arg === '--detail' || arg === '-d') opts.detail = next();
    else if (arg === '--out-dir' || arg === '-o')
      opts.outDir = path.resolve(next());
    else if (arg === '--video') opts.video = true;
    else if (arg === '--no-audio') opts.audio = false;
    else if (arg === '--share') opts.share = true;
    else if (arg === '--share-public') {
      opts.share = true;
      opts.sharePublic = true;
    } else if (arg === '--shows') opts.shows = true;
    else if (arg === '--profile' || arg === '-p') opts.profile = next();
    else if (arg === '--poll-seconds') opts.pollSeconds = Number(next());
    else if (arg === '--timeout-seconds') opts.timeoutSeconds = Number(next());
    else if (arg === '--dry-run') opts.dryRun = true;
    else throw new Error(`Unknown option: ${arg}`);
  }

  if (
    opts.brand === '' ||
    opts.resume === '' ||
    (opts.alternate && !opts.brand) ||
    (opts.brand && opts.shows)
  )
    throw Error('Invalid slot');
  if (
    ![opts.pollSeconds, opts.timeoutSeconds].every(
      (v) => Number.isSafeInteger(v) && v > 0 && v < 86400,
    )
  )
    throw Error('Invalid timing');
  if (!VALID_TYPES.has(opts.type)) {
    throw new Error(
      `--type must be audio, video, or infographic (got ${opts.type})`,
    );
  }
  if (opts.type === 'audio' && !VALID_MINUTES.has(opts.minutes)) {
    throw new Error(
      `--minutes must be one of 5, 10, 20, 30, 40 (got ${opts.minutes})`,
    );
  }
  if (opts.type === 'audio' && !opts.audio && !opts.video) {
    throw new Error(
      'Cannot combine --no-audio without --video (nothing to download)',
    );
  }
  return opts;
}

function runNlm(args, { dryRun = false, expectJson = true } = {}) {
  if (dryRun) {
    console.log(`[dry-run] nlm ${args.join(' ')}`);
    return null;
  }
  const res = spawnResolvedCli(
    spawnSync,
    { cmd: 'nlm', args },
    {
      encoding: 'utf8',
      timeout: 180_000,
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || '').trim();
    throw new Error(
      `nlm ${args.slice(0, 2).join(' ')} exited ${res.status}: ${detail}`,
    );
  }
  const out = (res.stdout || '').trim();
  if (!expectJson) return out;
  return out ? JSON.parse(out) : null;
}

function addProfile(args, profile) {
  if (profile) args.push('--profile', profile);
  return args;
}

function buildCreateArgs(opts) {
  const args = [opts.type, 'create', opts.notebook];
  if (opts.type === 'audio') {
    args.push('--format', 'immersive', '--minutes', String(opts.minutes));
    if (opts.archetype) args.push('--archetype', opts.archetype);
    if (opts.showJson) args.push('--show-json', opts.showJson);
  } else if (opts.type === 'video') {
    args.push('--format', opts.format, '--style', opts.style);
    if (opts.stylePrompt) args.push('--style-prompt', opts.stylePrompt);
  } else if (opts.type === 'infographic') {
    args.push(
      '--orientation',
      opts.orientation,
      '--detail',
      opts.detail,
      '--style',
      opts.style,
    );
  }
  if (opts.focus) args.push('--focus', opts.focus);
  args.push('--confirm', '--json');
  return addProfile(args, opts.profile);
}

function extractArtifactId(created) {
  return (
    created?.artifact_id ||
    created?.id ||
    created?.artifact?.artifact_id ||
    created?.artifact?.id ||
    null
  );
}

function extractArtifactRecord(statusPayload, artifactId) {
  if (!statusPayload) return null;
  if (Array.isArray(statusPayload)) {
    return (
      statusPayload.find((a) => (a.artifact_id || a.id) === artifactId) ||
      statusPayload[0] ||
      null
    );
  }
  if (Array.isArray(statusPayload.artifacts)) {
    return (
      statusPayload.artifacts.find(
        (a) => (a.artifact_id || a.id) === artifactId,
      ) ||
      statusPayload.artifacts[0] ||
      null
    );
  }
  return statusPayload.artifact || statusPayload;
}

function downloadOutputs(opts, artifactId, baseName) {
  const files = {};
  const runDownload = (subcmd, outPath, extraArgs = []) => {
    runNlm(
      addProfile(
        [
          'download',
          subcmd,
          opts.notebook,
          '--id',
          artifactId,
          ...extraArgs,
          '--output',
          outPath,
          '--no-progress',
        ],
        opts.profile,
      ),
      { dryRun: opts.dryRun, expectJson: false },
    );
    return outPath;
  };

  if (opts.type === 'audio') {
    if (opts.audio)
      files.audio = runDownload(
        'audio',
        path.join(opts.outDir, `${baseName}.m4a`),
      );
    if (opts.video)
      files.video = runDownload(
        'audio',
        path.join(opts.outDir, `${baseName}.mp4`),
        ['--video'],
      );
  } else if (opts.type === 'video') {
    files.video = runDownload(
      'video',
      path.join(opts.outDir, `${baseName}.mp4`),
    );
  } else if (opts.type === 'infographic') {
    files.infographic = runDownload(
      'infographic',
      path.join(opts.outDir, `${baseName}.png`),
    );
  }
  return files;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  if (opts.shows) {
    const shows = runNlm(
      addProfile(['audio', 'shows', opts.notebook, '--json'], opts.profile),
      {
        dryRun: opts.dryRun,
      },
    );
    if (shows) console.log(JSON.stringify(shows, null, 2));
    return;
  }

  return publish(opts, DEFAULT_OUT_DIR, {
    buildCreateArgs,
    runNlm,
    extractArtifactId,
    extractArtifactRecord,
    addProfile,
    downloadOutputs,
    sleepSync,
  });
}

try {
  main();
} catch (err) {
  console.error(`[publish-briefing] ERROR: ${err.message}`);
  process.exit(1);
}
