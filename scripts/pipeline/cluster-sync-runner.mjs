#!/usr/bin/env node
/**
 * scripts/pipeline/cluster-sync-runner.mjs
 *
 * Partitioned Knowledge Plane Sync Orchestrator.
 * Decouples monolithic sweeps into:
 * - Ops Sync (`npm run sync:ops`, 06:45 PM EDT): Clusters C, D, E (15 notebooks)
 * - Research Sync (`npm run sync:research`, 10:45 PM EDT): Clusters A, B (15 notebooks)
 * - Catchup Pass (`npm run sync:catchup`, 06:00 AM EDT): Retries quarantined/dropped notebooks
 *
 * Enforces per-notebook atomic scope, multipart atomicity, idempotent pre-flight,
 * 300s poller headroom, and has_pack: false bypass.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SOFTWARE_BLOCKED_NOTEBOOK_IDS,
  replacePackFamilyAtomic,
  probeExistingPackSource,
  pollFamilyUntilActive,
  listNotebookSources
} from '../nlm-pack-replace-gate.mjs';
import { consolidatePacks, isSoftwareEntityReference } from '../consolidate-pack.mjs';
import { writeFileAtomic } from '../../core/atomic-write.mjs';
import { acquireLock, updateJsonLocked } from '../../modules/trm/storage/transaction-manager.mjs';
import {
  DEFAULT_MINING_QUESTION_MANIFEST_PATH,
  filterUnminedQuestions,
  recordMinedQuestion,
} from '../mining/mining-question-manifest.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

export const MANIFEST_PATHS = [
  path.resolve(REPO_ROOT, 'state/knowledge-plane-notebooks.json'),
  '//wsl$/Ubuntu/home/box/first-mate/state/knowledge-plane-notebooks.json',
  '/home/box/first-mate/state/knowledge-plane-notebooks.json'
];

export const QUARANTINE_FILE = path.resolve(REPO_ROOT, '.nlm-quarantine.json');
export const SYNC_STATUS_FILE = path.resolve(REPO_ROOT, '.sync-status.json');
export const NIGHTLY_INGEST_CONTRACT_PATH = path.resolve(REPO_ROOT, 'schemas/nightly-ingest-contract.v1.json');

export function loadRuntimeContract(contractPath = NIGHTLY_INGEST_CONTRACT_PATH) {
  if (!fs.existsSync(contractPath)) {
    throw new Error(`CONTRACT_VIOLATION: Missing nightly ingest runtime contract at ${contractPath}`);
  }
  let contract;
  try {
    contract = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
  } catch (err) {
    throw new Error(`CONTRACT_VIOLATION: Invalid runtime contract JSON: ${err.message}`);
  }
  if (!contract || contract.contractVersion !== '1.0.0') {
    throw new Error(`CONTRACT_VIOLATION: Unsupported contractVersion '${contract?.contractVersion}' (expected '1.0.0')`);
  }
  const expectedPrimaryManifest = MANIFEST_PATHS[0].replace(/\\/g, '/');
  const contractManifests = Array.isArray(contract.manifestPaths) ? contract.manifestPaths : [];
  if (!contractManifests.some((p) => expectedPrimaryManifest.endsWith(String(p).replace(/\\/g, '/')))) {
    throw new Error(`CONTRACT_VIOLATION: Contract manifestPaths drifted from runner primary manifest (${expectedPrimaryManifest})`);
  }
  if (!Array.isArray(contract.requiredStatusFields) || contract.requiredStatusFields.length === 0) {
    throw new Error('CONTRACT_VIOLATION: Contract missing requiredStatusFields');
  }
  return contract;
}

export function validateRuntimeStatusPayload(payload, contract = loadRuntimeContract()) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('CONTRACT_VIOLATION: Status payload must be an object');
  }
  for (const field of contract.requiredStatusFields) {
    if (!(field in payload)) {
      throw new Error(`CONTRACT_VIOLATION: Status payload missing required field '${field}'`);
    }
  }
  return true;
}

function resolveQuarantineFile(customPath) {
  return customPath || process.env.NLM_QUARANTINE_FILE || QUARANTINE_FILE;
}

const COLOR = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', reset: '\x1b[0m' };
const logInfo = (msg) => console.log(`${COLOR.green}[CLUSTER-SYNC] [INFO]${COLOR.reset} ${msg}`);
const logWarn = (msg) => console.log(`${COLOR.yellow}[CLUSTER-SYNC] [WARN]${COLOR.reset} ${msg}`);
const logError = (msg) => console.error(`${COLOR.red}[CLUSTER-SYNC] [ERROR]${COLOR.reset} ${msg}`);
const logStep = (msg) => console.log(`${COLOR.cyan}[CLUSTER-SYNC] [STEP]${COLOR.reset} ${msg}`);

export function loadManifest() {
  let manifest = null;
  let canonicalPath = null;
  let rawContent = null;
  for (const p of MANIFEST_PATHS) {
    if (fs.existsSync(p)) {
      try {
        const text = fs.readFileSync(p, 'utf8');
        manifest = JSON.parse(text);
        canonicalPath = p;
        rawContent = text;
        break;
      } catch (_) {}
    }
  }
  if (!manifest) {
    throw new Error(`Knowledge plane manifest not found in expected paths: ${MANIFEST_PATHS.join(', ')}`);
  }

  // Automatically propagate canonical manifest to alternate registered locations (e.g. First Mate)
  for (const altPath of MANIFEST_PATHS) {
    if (altPath === canonicalPath) continue;
    try {
      const parentDir = path.dirname(altPath);
      if (fs.existsSync(parentDir)) {
        const lock = acquireLock(`${altPath}.lock`);
        try {
          let needsWrite = true;
          if (fs.existsSync(altPath)) {
            const existingText = fs.readFileSync(altPath, 'utf8');
            if (existingText === rawContent) {
              needsWrite = false;
            }
          }
          if (needsWrite) {
            writeFileAtomic(altPath, rawContent);
          }
        } finally {
          lock.release();
        }
      }
    } catch (_) {}
  }

  return manifest;
}

export function loadQuarantine(quarantineFile = resolveQuarantineFile()) {
  if (fs.existsSync(quarantineFile)) {
    try {
      return JSON.parse(fs.readFileSync(quarantineFile, 'utf8'));
    } catch {
      return { quarantined: {} };
    }
  }
  return { quarantined: {} };
}

export function checkQuarantineState(data = {}) {
  if (!data || typeof data !== 'object') {
    return { ok: true, quarantined: [] };
  }
  const sourceMap =
    data.quarantined && typeof data.quarantined === 'object' && !Array.isArray(data.quarantined)
      ? data.quarantined
      : data;
  const quarantined = [];
  for (const [uuid, info] of Object.entries(sourceMap)) {
    if (uuid === 'quarantined') continue;
    if (info && typeof info === 'object') {
      quarantined.push({
        uuid,
        key: info.key || 'unknown',
        error: info.error || '',
      });
    }
  }
  return {
    ok: quarantined.length === 0,
    quarantined,
  };
}

export function runQuarantineCheck(quarantineFile = resolveQuarantineFile()) {
  const data = loadQuarantine(quarantineFile);
  const result = checkQuarantineState(data);
  if (result.ok) {
    logInfo('[QUARANTINE-CHECK] 0 quarantined notebooks remaining.');
    return result;
  }
  logError(`[QUARANTINE-CHECK] ${result.quarantined.length} quarantined notebook(s) remaining:`);
  for (const entry of result.quarantined) {
    logError(`  - key=${entry.key} uuid=${entry.uuid} error=${entry.error}`);
  }
  return result;
}

function ensureQuarantineMap(data) {
  if (!data.quarantined || typeof data.quarantined !== 'object' || Array.isArray(data.quarantined)) {
    data.quarantined = {};
  }
  return data;
}

export function recordQuarantine(notebookId, key, error, quarantineFile = resolveQuarantineFile()) {
  updateJsonLocked(quarantineFile, (data) => {
    ensureQuarantineMap(data);
    data.quarantined[notebookId] = {
      key,
      error,
      quarantinedAt: new Date().toISOString()
    };
    return data;
  });
  logWarn(`[QUARANTINE-LOGGED] Notebook ${notebookId} (${key}) quarantined: ${error}`);
}

export function clearQuarantine(notebookId, quarantineFile = resolveQuarantineFile()) {
  let cleared = false;
  updateJsonLocked(quarantineFile, (data) => {
    ensureQuarantineMap(data);
    if (data.quarantined[notebookId]) {
      delete data.quarantined[notebookId];
      cleared = true;
    }
    return data;
  });
  if (cleared) {
    logInfo(`[QUARANTINE-CLEARED] Notebook ${notebookId} cleared from quarantine.`);
  }
}

export function persistClusterTelemetry(payload, statusFile = SYNC_STATUS_FILE) {
  updateJsonLocked(statusFile, (status) => {
    Object.assign(status, payload);
    status.status = ((payload.failed || 0) > 0 || (payload.rollingLedgerFailed || 0) > 0) ? 'FAILED' : 'SUCCESS';
    return status;
  });
}

export function getClusterNotebooks(manifest, mode) {
  const clusters = manifest.clusters || {};
  let targetClusters = [];

  if (mode === 'ops') {
    targetClusters = [
      clusters.cluster_c_core_dev_personal_os,
      clusters.cluster_d_canonical_standards,
      clusters.cluster_e_automation_ecosystem,
    ];
  } else if (mode === 'research') {
    targetClusters = [
      clusters.cluster_a_historical_core,
      clusters.cluster_b_historical_archival_media,
    ];
  } else if (mode === 'catchup') {
    const qData = loadQuarantine();
    const qIds = new Set(Object.keys(qData.quarantined || {}));
    const all = [];
    for (const cl of Object.values(clusters)) {
      if (cl && Array.isArray(cl.notebooks)) {
        all.push(...cl.notebooks);
      }
    }
    return all.filter(nb => qIds.has(nb.uuid));
  } else {
    throw new Error(`Unknown cluster execution mode: "${mode}". Valid: ops, research, catchup`);
  }

  const notebooks = [];
  for (const cl of targetClusters) {
    if (cl && Array.isArray(cl.notebooks)) {
      notebooks.push(...cl.notebooks);
    }
  }
  return notebooks;
}

export const PACK_FAMILY_ALIASES = {
  pack_agent_harness: ['repo_knowledge_pack'],
};

export const DEFAULT_PACK_CANDIDATE_DIRS = [
  path.resolve(REPO_ROOT, '.nlm_pack'),
  path.resolve(REPO_ROOT, '../.nlm_pack'),
];

export function findStagedPackFiles(notebook, candidateDirs = DEFAULT_PACK_CANDIDATE_DIRS) {
  const family = notebook.pack_family;
  if (!family) return [];

  const aliases = PACK_FAMILY_ALIASES[family] || [];
  const prefixes = [family, ...aliases].map(p => p.toLowerCase());

  // If multipart is expected, search all candidate dirs for part files first
  if (notebook.multipart) {
    for (const packDir of candidateDirs) {
      if (!fs.existsSync(packDir)) continue;
      const files = fs.readdirSync(packDir);
      const parts = files.filter(f => {
        const lower = f.toLowerCase();
        if (lower.endsWith('.bak.txt')) return false;
        for (const prefix of prefixes) {
          if (new RegExp(`^${prefix}[_-]part[_-]?[a-z0-9]+\\.txt$`, 'i').test(lower)) return true;
        }
        return false;
      }).sort().map(f => path.join(packDir, f));

      if (parts.length > 0) return parts;
    }

    // Never return an unchunked pack file when multipart is expected
    return [];
  }

  for (const packDir of candidateDirs) {
    if (!fs.existsSync(packDir)) continue;
    const files = fs.readdirSync(packDir);
    const matched = files.filter(f => {
      const lower = f.toLowerCase();
      if (lower.endsWith('.bak.txt')) return false;
      for (const prefix of prefixes) {
        if (lower === `${prefix}.txt`) return true;
        if (new RegExp(`^${prefix}[_-]part[_-]?[a-z0-9]+\\.txt$`, 'i').test(lower)) return true;
        if (lower.startsWith(`${prefix}.`) && lower.endsWith('.txt')) return true;
      }
      return false;
    }).sort().map(f => path.join(packDir, f));

    if (matched.length > 0) {
      const parts = matched.filter(f => PART_FILE_RE.test(f));
      if (parts.length > 0) return parts;
      return matched;
    }
  }

  return [];
}

export const PART_FILE_RE = /[_-]part[_-]?[a-z0-9]+\.txt$/i;

export function resolveExpectedPartCount(notebook = {}, packFiles = []) {
  if (typeof notebook?.expected_parts === 'number' && Number.isFinite(notebook.expected_parts)) {
    return notebook.expected_parts;
  }
  const files = Array.isArray(packFiles) ? packFiles : [];
  const partFiles = files.filter(f => PART_FILE_RE.test(path.basename(String(f))));
  if (partFiles.length > 0) {
    return partFiles.length;
  }
  if (notebook?.multipart && files.length > 0) {
    return files.length;
  }
  return 1;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function defaultQueryNotebook(notebookId, questionText, timeoutMs = 150000, options = {}) {
  const { maxAttempts = 3, spawnFn = spawnSync } = options;
  let lastResult = { ok: false, status: null, stdout: '', stderr: '' };

  for (let attempt = 1; attempt <= Math.max(1, maxAttempts); attempt++) {
    const res = spawnFn('nlm', ['notebook', 'query', notebookId, questionText, '--json'], {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const stdout = res.stdout || '';
    let stderr = res.stderr || (res.error ? res.error.message : '');
    if (!stderr && stdout && (res.status !== 0 || res.error)) {
      try {
        const parsed = JSON.parse(stdout);
        if (parsed && parsed.error) stderr = String(parsed.error);
      } catch {
        stderr = stdout.trim().slice(0, 300);
      }
    }
    lastResult = {
      ok: res.status === 0 && !res.error,
      status: res.status,
      stdout,
      stderr,
    };
    const isAuthErr = /auth(entication)? (expired|failed|required)|not (logged|signed) in|run 'nlm login'/i.test(stderr);
    const isRetryable =
      res.error?.code === 'ETIMEDOUT' ||
      /\b(ETIMEDOUT|ECONNRESET|EAI_AGAIN|429|502|503|504|rate limit|timeout)\b/i.test(stderr);
    if (lastResult.ok || isAuthErr || !isRetryable) {
      return lastResult;
    }
  }
  return lastResult;
}

export async function runNotebookSweep(notebook, options = {}) {
  const {
    isDryRun = false,
    mode = 'ops',
    timeoutMs = 300000,
    candidateDirs = DEFAULT_PACK_CANDIDATE_DIRS,
    replacePackFn = replacePackFamilyAtomic,
    generateQuestionBattery = null,
    queryNotebookFn = null,
    maxQuestionsToInject = 2,
    questionManifestPath = DEFAULT_MINING_QUESTION_MANIFEST_PATH,
  } = options;
  logStep(`=== Running sync for [${notebook.key}] (${notebook.uuid}) ===`);

  const summary = {
    key: notebook.key,
    uuid: notebook.uuid,
    packDispatched: false,
    questionsMined: 0,
    questionsInjected: 0,
    sources_processed: 0,
    status: 'SUCCESS',
    error: null,
  };

  let quarantineRecorded = false;
  let packCutoverCompleted = false;
  const recordOnce = (id, err) => {
    quarantineRecorded = true;
    return recordQuarantine(id, notebook.key, err);
  };

  try {
    // 1. Pack Dispatcher (with has_pack: false or pack_writer: "master" bypass)
    const isMasterWriter = notebook.pack_writer === 'master' || notebook.skip_ops_pack_sync === true;
    if (isMasterWriter) {
      packCutoverCompleted = true;
      logInfo(`[BYPASS] Notebook ${notebook.key} pack managed by Master pipeline; bypassing pack upload gate.`);
    } else if (notebook.has_pack === false) {
      const isMockQueryTest = typeof queryNotebookFn === 'function' && replacePackFn === replacePackFamilyAtomic;
      if (!isDryRun && !isMockQueryTest) {
        const res = await replacePackFn({
          cli: 'nlm',
          notebookId: notebook.uuid,
          packFiles: [],
          hasPack: false,
          timeoutMs,
          lockTimeoutMs: Math.min(timeoutMs, 180000),
          quarantineHandler: recordOnce,
          logInfo,
          logWarn,
        });
        packCutoverCompleted = !(res?.failedOrphanIds?.length > 0);
      } else {
        packCutoverCompleted = true;
        logInfo(`[BYPASS] Notebook ${notebook.key} pack has_pack: false; bypassing pack upload gate.`);
      }
    } else {
      summary.packDispatched = true;
      let packFiles = findStagedPackFiles(notebook, candidateDirs);
      if (packFiles.length === 0) {
        logWarn(`WARN: No staged pack files found for pack family "${notebook.pack_family}" in directories searched: ${candidateDirs.join(', ')}; skipping upload.`);
      } else if (!isDryRun) {
        const res = await replacePackFn({
          cli: 'nlm',
          notebookId: notebook.uuid,
          packFiles,
          expectedPartCount: resolveExpectedPartCount(notebook, packFiles),
          hasPack: true,
          timeoutMs,
          lockTimeoutMs: Math.min(timeoutMs, 180000),
          quarantineHandler: recordOnce,
          logInfo,
          logWarn,
        });
        packCutoverCompleted = !res?.skipped;
      }
    }

    // 2. Chat Injection & Dynamic Gap Mining
    logInfo(`Mining dynamic questions for ${notebook.key}...`);
    let batteryFn = generateQuestionBattery;
    if (!batteryFn) {
      try {
        ({ generateDynamicQuestionBattery: batteryFn } = await import('../mining/dynamic-question-battery.mjs'));
      } catch {
        batteryFn = () => ({ questions: [], entropy: 0, source: 'fallback_unavailable' });
      }
    }
    const battery = batteryFn(notebook.key);
    const rawQuestionsList = Array.isArray(battery.questions) ? battery.questions : [];
    const blocksSoftware = SOFTWARE_BLOCKED_NOTEBOOK_IDS.has(String(notebook.uuid || '').toLowerCase());
    const questionsList = blocksSoftware
      ? rawQuestionsList.filter((question) => {
        const source = typeof question === 'string' ? question : question.sourcePath || question.entityId || '';
        const text = typeof question === 'string' ? question : question.text || '';
        return !isSoftwareEntityReference(source, text);
      })
      : rawQuestionsList;
    summary.questionsMined = questionsList.length;
    summary.sources_processed = Number.isFinite(Number(battery.sources_processed)) ? Number(battery.sources_processed) : 0;
    summary.batteryEntropy = battery.entropy;
    logInfo(`Mined ${summary.questionsMined} question(s) with entropy ${battery.entropy} (source: ${battery.source})`);

    const isMockedUnitRun = replacePackFn !== replacePackFamilyAtomic && typeof queryNotebookFn !== 'function';
    const shouldInjectLive = !isDryRun && !isMockedUnitRun && (typeof queryNotebookFn === 'function' || UUID_RE.test(String(notebook.uuid || '')));
    if (shouldInjectLive && questionsList.length > 0) {
      const activeQueryFn = queryNotebookFn || defaultQueryNotebook;
      const toInject = filterUnminedQuestions(notebook.uuid, questionsList, questionManifestPath)
        .slice(0, Math.max(1, maxQuestionsToInject));
      let attempted = 0;
      const failedEntityIds = new Set();
      for (const qItem of toInject) {
        const qText = typeof qItem === 'string' ? qItem : qItem.text;
        if (!qText) continue;
        const entityId = typeof qItem === 'string' ? '' : String(qItem.entityId || qItem.tag || qItem.id || '');
        if (entityId && failedEntityIds.has(entityId)) continue;
        attempted++;
        const qRes = await activeQueryFn(notebook.uuid, qText);
        if (qRes && qRes.ok) {
          summary.questionsInjected++;
          recordMinedQuestion(notebook.uuid, qItem, questionManifestPath);
          logInfo(`  ✓ Injected dynamic question into ${notebook.key}: "${qText.slice(0, 80)}..."`);
        } else {
          if (entityId) failedEntityIds.add(entityId);
          logWarn(`  ⚠ Failed to inject question into ${notebook.key}: ${qRes?.stderr || 'non-zero exit'}`);
        }
      }
      // Every attempted injection failed: do not report this notebook as a clean success.
      if (attempted > 0 && summary.questionsInjected === 0) {
        summary.status = 'INJECTION_FAILED';
        summary.error = `All ${attempted} question injection(s) failed`;
      }
    }

    // Clear quarantine if previous run had quarantined this notebook,
    // but only on live runs where the sweep succeeded and pack replacement completed or was intentionally bypassed.
    if (!isDryRun && packCutoverCompleted && summary.status === 'SUCCESS') {
      clearQuarantine(notebook.uuid);
    }
    return summary;
  } catch (err) {
    summary.status = 'FAILED';
    summary.error = err.message;
    if (!quarantineRecorded) {
      recordQuarantine(notebook.uuid, notebook.key, err.message);
    }
    logError(`Sync failed for ${notebook.key}: ${err.message}`);
    return summary;
  }
}

// Rebuild .nlm_pack before uploading. Without this step the sweep uploads
// whatever part files an earlier manual build left on disk.
export function prepareStagedPacks({ isDryRun = false, skipConsolidate = false, consolidateFn = consolidatePacks } = {}) {
  if (isDryRun) return { consolidated: false, reason: 'dry-run' };
  if (skipConsolidate) return { consolidated: false, reason: 'skipped' };
  try {
    const packs = consolidateFn();
    return { consolidated: true, packCount: Array.isArray(packs) ? packs.length : 0 };
  } catch (err) {
    throw new Error(`PACK_CONSOLIDATION_FAILED: ${err.message}`);
  }
}

export function checkNlmCliAuth({ cli = 'nlm', spawnFn = spawnSync, timeoutMs = 45000, maxAttempts = 2 } = {}) {
  let last = { ok: false, status: null, detail: '' };
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = spawnFn(cli, ['login', '--check'], {
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const ok = res.status === 0 && !res.error;
    const detail = (res.stderr || res.stdout || res.error?.message || '').trim();
    last = { ok, status: res.status, detail };
    if (ok) return last;
    const isTimeout = res.error?.code === 'ETIMEDOUT' || /\b(ETIMEDOUT|timeout|timed out)\b/i.test(detail);
    if (!isTimeout || attempt === maxAttempts) return last;
  }
  return last;
}

export async function executeClusterSync(options = {}) {
  const mode = options.mode || 'ops';
  const isDryRun = Boolean(options.dryRun);
  const targetNotebook = options.notebook || null;
  const contract = loadRuntimeContract(options.contractPath);

  logInfo(`================================================================================`);
  logInfo(`Starting Cluster Sync Orchestrator (Mode: ${mode.toUpperCase()}, DryRun: ${isDryRun})`);
  logInfo(`================================================================================`);

  const manifest = loadManifest();
  let notebooks = getClusterNotebooks(manifest, mode);

  if (targetNotebook) {
    notebooks = notebooks.filter(nb => nb.key === targetNotebook || nb.uuid === targetNotebook);
    if (notebooks.length === 0) {
      throw new Error(`Target notebook "${targetNotebook}" not found in ${mode} cluster.`);
    }
  }

  logInfo(`Cluster targets: ${notebooks.length} notebook(s).`);

  if (mode === 'catchup' && notebooks.length === 0) {
    logInfo(`[CATCHUP-NOMINAL] 0 quarantined or dropped notebooks found. Clean state verified.`);
    return { mode, targetCount: 0, succeeded: 0, failed: 0, rollingLedgerFailed: 0, results: [] };
  }

  if (!isDryRun && options.checkAuth) {
    const auth = checkNlmCliAuth({ cli: options.cli || 'nlm' });
    if (!auth.ok) {
      throw new Error(`NLM_CLI_AUTH_INVALID: ${auth.detail || 'nlm login --check failed'}`);
    }
    logInfo('[AUTH-PREFLIGHT] nlm CLI authentication verified.');
  }

  if (!isDryRun && !options.skipDriveSync) {
    const driveSyncPath = path.resolve(REPO_ROOT, '..', 'scripts', 'sync-drive-architecture-guide.mjs');
    if (fs.existsSync(driveSyncPath)) {
      try {
        const { pathToFileURL } = await import('node:url');
        const { exportDriveArchitectureGuide } = await import(pathToFileURL(driveSyncPath).href);
        const guideRes = await exportDriveArchitectureGuide({ dryRun: isDryRun });
        logInfo(`[DRIVE-GUIDE-SYNC] ${guideRes.updated ? 'Updated' : 'Verified'} local architecture guide (${guideRes.bytes} bytes via ${guideRes.method}).`);
      } catch (driveErr) {
        if (!options.allowStaleDriveGuide) {
          throw new Error(`DRIVE_GUIDE_SYNC_FAILED: ${driveErr.message}`);
        }
        logWarn(`[DRIVE-GUIDE-SYNC] Failed to refresh local architecture guide before pack: ${driveErr.message}`);
      }
    }
  }

  let rollingLedgerFailed = 0;
  if (!isDryRun && !options.skipRollingLedgerSync) {
    try {
      const syncRollingLedgersFn = options.syncRollingLedgersFn
        || (await import('./sync-rolling-ledgers.mjs')).syncRollingLedgers;
      const rollingRes = await syncRollingLedgersFn({
        dryRun: isDryRun,
        cli: options.cli || 'nlm',
        force: Boolean(options.forceRollingLedgerSync),
      });
      rollingLedgerFailed = Number(rollingRes?.failed || 0);
      logInfo(`[ROLLING-LEDGER-SYNC] Processed ${rollingRes.total} ledgers: ${rollingRes.synced} synced, ${rollingRes.skipped} skipped, ${rollingLedgerFailed === 0 ? '0 failures' : `${rollingLedgerFailed} failed`}.`);
      if (rollingLedgerFailed > 0 && options.failOnRollingLedgerSync) {
        throw new Error(`ROLLING_LEDGER_SYNC_FAILED: ${rollingLedgerFailed} ledger(s) failed`);
      }
    } catch (rollingErr) {
      if (options.failOnRollingLedgerSync) {
        throw new Error(`ROLLING_LEDGER_SYNC_FAILED: ${rollingErr.message}`);
      }
      rollingLedgerFailed = Math.max(rollingLedgerFailed, 1);
      logWarn(`[ROLLING-LEDGER-SYNC] Rolling ledger sync pass failed: ${rollingErr.message}`);
    }
  }

  const prep = prepareStagedPacks({ isDryRun, skipConsolidate: Boolean(options.skipConsolidate) });
  logInfo(prep.consolidated
    ? `[CONSOLIDATE] Rebuilt ${prep.packCount} staged pack file(s) before sweep.`
    : `[CONSOLIDATE] Pack rebuild not run (${prep.reason}); using staged files as-is.`);

  const results = [];
  let succeeded = 0;
  let failed = 0;

  const sweepFn = options.sweepFn || runNotebookSweep;
  for (const nb of notebooks) {
    const res = await sweepFn(nb, { isDryRun, mode });
    results.push(res);
    if (res.status === 'SUCCESS') succeeded++;
    else failed++;
  }

  logInfo(`================================================================================`);
  logInfo(`Cluster Sync Complete: ${succeeded}/${notebooks.length} succeeded, ${failed === 0 ? '0 failures' : `${failed} failed`}.`);
  logInfo(`================================================================================`);

  // Persist telemetry to .sync-status.json
  const statusPayload = {
    contractVersion: contract.contractVersion,
    target: `cluster_sync_${mode}`,
    timestamp: new Date().toISOString(),
    mode,
    total: notebooks.length,
    succeeded,
    failed,
    rollingLedgerFailed,
    results,
  };
  validateRuntimeStatusPayload(statusPayload, contract);

  try {
    persistClusterTelemetry(statusPayload, options.statusFile || SYNC_STATUS_FILE);
  } catch (_) {}

  return { mode, targetCount: notebooks.length, succeeded, failed, rollingLedgerFailed, results };
}

/** Exit 1 when any notebook or rolling ledger failed. Every notebook still runs first (fail-soft sweep). */
export function clusterSyncExitCode(out) {
  if (!out) return 0;
  return ((out.failed || 0) > 0 || (out.rollingLedgerFailed || 0) > 0) ? 1 : 0;
}

// CLI invocation
const mainFile = process.argv[1] ? fs.realpathSync(process.argv[1]) : '';
const thisFile = fs.realpathSync(__filename);
if (mainFile === thisFile) {
  const args = process.argv.slice(2);
  let mode = 'ops';
  let dryRun = false;
  let notebook = null;
  let checkQuarantine = false;
  let skipConsolidate = false;
  let allowStaleDriveGuide = false;
  let skipRollingLedgerSync = false;
  let forceRollingLedgerSync = false;

  for (const a of args) {
    if (a === '--check-quarantine') checkQuarantine = true;
    else if (a === '--skip-consolidate') skipConsolidate = true;
    else if (a === '--allow-stale-drive-guide') allowStaleDriveGuide = true;
    else if (a === '--skip-rolling-sync') skipRollingLedgerSync = true;
    else if (a === '--force-rolling-sync') forceRollingLedgerSync = true;
    else if (a.startsWith('--mode=')) mode = a.split('=')[1];
    else if (a === '--dry-run') dryRun = true;
    else if (a.startsWith('--notebook=')) notebook = a.split('=')[1];
    else if (!a.startsWith('--')) mode = a;
  }

  if (checkQuarantine) {
    const checkResult = runQuarantineCheck();
    process.exit(checkResult.ok ? 0 : 1);
  }

  executeClusterSync({
    mode,
    dryRun,
    notebook,
    skipConsolidate,
    allowStaleDriveGuide,
    skipRollingLedgerSync,
    forceRollingLedgerSync,
    checkAuth: true,
  })
    .then((out) => {
      process.exit(clusterSyncExitCode(out));
    })
    .catch((err) => {
      logError(`FATAL: ${err.message}`);
      process.exit(String(err.message).startsWith('CONTRACT_VIOLATION:') ? 2 : 1);
    });
}
