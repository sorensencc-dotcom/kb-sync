import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { loadDriveConfig, KB_SYNC_ROOT, fetchWithDriveRateLimitBackoff, isTransientDriveResponse } from './trm-drive-common.mjs';
import { validateFinding, validateMobileInboxDrop } from './validate-drive-findings.mjs';
import { sweepStaleLocks } from './reconciler/stale-lock-sweeper.mjs';
import { isAudioFile, ingestAudioDrop } from './trm-audio-drop.mjs';
import { createLockFile, removeDeadLockFile, removeLockIfUnchanged, ownProcessStartToken } from '../core/pid-lock.mjs';
import { writeFileAtomic } from '../core/atomic-write.mjs';
import { acquireLock } from '../modules/trm/storage/transaction-manager.mjs';

export async function withInboxLock(lockPath, fn, options = {}) {
  const timeoutMs = options.timeoutMs ?? 5000;
  const startTime = Date.now();
  let delayMs = 50;
  const nonce = crypto.randomBytes(6).toString('hex');
  const payload = {
    pid: process.pid,
    hostname: os.hostname(),
    createdAt: Date.now(),
    nonce,
    ...(process.platform !== 'win32' ? { ownerStartedAt: ownProcessStartToken() } : {}),
  };
  const body = JSON.stringify(payload);

  const lockDir = path.dirname(lockPath);
  if (!fs.existsSync(lockDir)) {
    fs.mkdirSync(lockDir, { recursive: true });
  }

  while (!createLockFile(lockPath, body)) {
    const reapResult = removeDeadLockFile(lockPath);
    if (reapResult.state === 'removed' || reapResult.state === 'missing') {
      continue;
    }

    if (Date.now() - startTime >= timeoutMs) {
      throw new Error(`Inbox lock timeout exceeded (${timeoutMs}ms): ${lockPath}`);
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(delayMs * 2, 1000);
  }

  try {
    return await fn();
  } finally {
    try {
      removeLockIfUnchanged(lockPath, body);
    } catch {}
  }
}

export function detectReadySignal(entry) {
  if (entry.hasSidecar) return 'sidecar';
  if (entry.frontmatter && (entry.frontmatter.ready === true || entry.frontmatter.completed === true)) return 'frontmatter';
  if (/\.(READY|COMPLETED)\./i.test(entry.filename)) return 'filename';
  if (/\s(READY|COMPLETED)(\.[^.]+)?$/i.test(entry.filename)) return 'gdoc_title';
  return null;
}

export function resolveTopicTargetDir({ topic, date, KB_SYNC_ROOT, conversationsDir, customTargets = {} }) {
  const normalizedTopic = (topic || '').toLowerCase().trim();
  if (customTargets[normalizedTopic]) return customTargets[normalizedTopic];

  switch (normalizedTopic) {
    case 'cic':
      return path.join(conversationsDir || path.join(KB_SYNC_ROOT, 'obsidian', 'vault', 'wiki', 'conversations'), date);
    case 'spec':
    case 'specs':
      return path.join(KB_SYNC_ROOT, 'wiki', 'specs', date);
    case 'rewrite':
      return path.join(KB_SYNC_ROOT, 'wiki', 'rewrite', date);
    case 'trm':
      return path.join(KB_SYNC_ROOT, 'wiki', 'research', date);
    case 'kb':
      return path.join(KB_SYNC_ROOT, 'wiki', 'concepts', date);
    default:
      return path.join(KB_SYNC_ROOT, 'wiki', 'inbox', date);
  }
}

function qualifyActionId(frontmatter, slug, filename) {
  if (frontmatter.action_id) return String(frontmatter.action_id);
  const id = String(frontmatter.id || '');
  if (!/^ACT-0[1-9]$/i.test(id)) return '';

  let created = new Date(frontmatter.created);
  if (Number.isNaN(created.getTime())) {
    const filenameTimestamp = filename.match(/^(\d{4}-\d{2}-\d{2})T(\d{6})Z/i);
    created = filenameTimestamp
      ? new Date(`${filenameTimestamp[1]}T${filenameTimestamp[2].slice(0, 2)}:${filenameTimestamp[2].slice(2, 4)}:${filenameTimestamp[2].slice(4)}Z`)
      : new Date(NaN);
  }
  if (Number.isNaN(created.getTime())) return null;
  const intent = String(frontmatter.intent || frontmatter.title || slug)
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${id.toUpperCase()}-${intent}-${created.toISOString().replace(/[-:]/g, '').replace('.000', '')}`;
}

export function hashFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    // If file is large (> 10MB), use fast mtime+size fingerprint to avoid blocking heap/IO in debounce
    if (stat.size > 10 * 1024 * 1024) {
      return `stat-${stat.mtimeMs}-${stat.size}`;
    }
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  } catch {
    // For virtual cloud files or unreadable stubs, return mtime string as stable surrogate
    try {
      const stat = fs.statSync(filePath);
      return `stat-${stat.mtimeMs}-${stat.size}`;
    } catch {
      return null;
    }
  }
}

export async function batchDebounceFiles(filePaths, debounceMs = 15000) {
  const t0 = new Map();
  for (const fp of filePaths) {
    const c = hashFile(fp);
    if (c !== null) t0.set(fp, c);
  }
  if (t0.size === 0) return [];
  await new Promise(r => setTimeout(r, debounceMs));
  const stable = [];
  for (const [fp, content] of t0.entries()) {
    if (hashFile(fp) === content) stable.push(fp);
  }
  return stable;
}

async function openDriveFsHandles() {
  const handles = [];
  const driveFsBase = path.join(process.env.LOCALAPPDATA || '', 'Google', 'DriveFS');
  if (!fs.existsSync(driveFsBase)) return handles;
  try {
    const Database = (await import('better-sqlite3')).default;
    const entries = fs.readdirSync(driveFsBase);
    for (const entry of entries) {
      const dbPath = path.join(driveFsBase, entry, 'mirror_metadata_sqlite.db');
      if (fs.existsSync(dbPath)) {
        try {
          const db = new Database(dbPath, { readonly: true });
          const stmt = db.prepare("SELECT id FROM items WHERE local_title LIKE ? AND mime_type = 'application/vnd.google-apps.document' LIMIT 1");
          handles.push({ db, stmt });
        } catch {}
      }
    }
  } catch {}
  return handles;
}

function closeDriveFsHandles(handles) {
  for (const handle of handles) {
    try { handle.db.close(); } catch {}
  }
}

export async function resolveGoogleDocId(filePath, options = {}) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      try {
        const parsed = JSON.parse(raw);
        if (parsed.doc_id) return parsed.doc_id;
        if (parsed.id) return parsed.id;
      } catch {}
    }
  } catch {}

  // Fallback: Query local Google DriveFS SQLite metadata database (reusing shared handles when provided)
  const baseName = path.basename(filePath).replace(/\.gdoc$/i, '').replace(/\s+READY$/i, '').trim();
  let ownedHandles = null;
  let handles;
  if (Array.isArray(options.driveFsHandles)) {
    handles = options.driveFsHandles;
  } else if (typeof options.getDriveFsHandles === 'function') {
    handles = await options.getDriveFsHandles();
  } else {
    ownedHandles = await openDriveFsHandles();
    handles = ownedHandles;
  }

  try {
    for (const handle of handles) {
      try {
        const row = handle.stmt.get(`%${baseName}%`);
        if (row && row.id) return row.id;
      } catch {}
    }
  } finally {
    if (ownedHandles) closeDriveFsHandles(ownedHandles);
  }

  return null;
}

const RETRYABLE_DOC_ERROR_RE = /\b(429|500|502|503|504)\b|rate[_ ]?limit|quota[_ ]?exceeded|timeout|timed out|econnreset|etimedout|enotfound|eai_again|fetch failed|network/i;

function isRetryableDocFetcherFailure(resOrErr) {
  if (!resOrErr) return false;
  if (resOrErr.retryable === true) return true;
  const msg = typeof resOrErr === 'string'
    ? resOrErr
    : (resOrErr.error || resOrErr.message || '');
  return RETRYABLE_DOC_ERROR_RE.test(String(msg));
}

export async function fetchGoogleDocResult(docId, options = {}) {
  const maxAttempts = options.maxAttempts || 3;
  const baseMs = options.rateLimitBackoffBaseMs ?? 500;

  if (options.docFetcher) {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await options.docFetcher(docId);
        if (res && res.ok) return { content: res.content, retryableFailure: false };
        const retryable = isRetryableDocFetcherFailure(res);
        if (!retryable || attempt === maxAttempts - 1) {
          return { content: null, retryableFailure: retryable };
        }
      } catch (err) {
        const retryable = isRetryableDocFetcherFailure(err);
        if (!retryable || attempt === maxAttempts - 1) {
          return { content: null, retryableFailure: retryable };
        }
      }
      await new Promise((r) => setTimeout(r, baseMs * Math.pow(2, attempt)));
    }
    return { content: null, retryableFailure: true };
  }

  if (!options.authBearer && !process.env.GOOGLE_OAUTH_TOKEN) {
    return { content: null, retryableFailure: false };
  }

  const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;
  try {
    const headers = {};
    if (options.authBearer) {
      headers['Authorization'] = `Bearer ${options.authBearer}`;
    } else if (process.env.GOOGLE_OAUTH_TOKEN) {
      headers['Authorization'] = `Bearer ${process.env.GOOGLE_OAUTH_TOKEN}`;
    }
    const resp = await fetchWithDriveRateLimitBackoff(exportUrl, { headers }, options);
    if (!resp.ok) {
      const bodyText = resp.status === 403 && typeof resp.clone === 'function'
        ? await resp.clone().text().catch(() => '')
        : '';
      return { content: null, retryableFailure: isTransientDriveResponse(resp.status, bodyText) };
    }
    const text = await resp.text();
    if (text.trim().startsWith('<!DOCTYPE html>') || text.includes('<html')) {
      return { content: null, retryableFailure: false };
    }
    return { content: text, retryableFailure: false };
  } catch {
    return { content: null, retryableFailure: true };
  }
}

export async function fetchGoogleDocContent(docId, options = {}) {
  const res = await fetchGoogleDocResult(docId, options);
  return res.content;
}

export function updateRegistryRow(registryPath, gapId) {
  if (!fs.existsSync(registryPath)) return;
  const lock = acquireLock(`${registryPath}.lock`);
  try {
    const content = fs.readFileSync(registryPath, 'utf8');
    const lines = content.split('\n');
    const updated = lines.map(line => {
      if (line.includes(`| ${gapId} `) || line.startsWith(`| ${gapId}|`)) {
        if (!line.includes('needs_review')) {
          return line.trimEnd() + ' <!-- needs_review: true -->';
        }
      }
      return line;
    });
    writeFileAtomic(registryPath, updated.join('\n'));
  } finally {
    lock.release();
  }
}

function isGoogleDrivePath(targetPath) {
  const normalized = String(targetPath || '').replace(/\\/g, '/');
  return /^[a-zA-Z]:\/My Drive(\/|$)/i.test(normalized);
}

function ensureDir(dir) {
  if (!dir || fs.existsSync(dir)) return true;
  if (isGoogleDrivePath(dir)) {
    const driveMount = dir.replace(/\\/g, '/').match(/^([a-zA-Z]:\/My Drive)/i)?.[1];
    if (!driveMount || !fs.existsSync(driveMount)) {
      return false;
    }
    try {
      fs.mkdirSync(dir, { recursive: true });
      return true;
    } catch (err) {
      if (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'ENOENT') {
        console.warn(`[trm-ingest-drive] Skipping mkdir on Google Drive path (${err.code}): ${dir}`);
        return false;
      }
      throw err;
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  return true;
}

export async function ingestDriveFindings(options = {}) {
  const config = loadDriveConfig();
  const driveRoot = options.driveRoot || config.drive_buffer_root;
  const rfcDir = options.rfcDir || path.join(KB_SYNC_ROOT, 'wiki', 'research');
  const conversationsDir = options.conversationsDir || path.join(KB_SYNC_ROOT, 'obsidian', 'vault', 'wiki', 'conversations');
  const registryPath = options.registryPath || path.join(KB_SYNC_ROOT, 'trm-research-gaps.md');
  const logPath = options.logPath || path.join(KB_SYNC_ROOT, 'wiki', 'Log.md');
  const repoRoot = options.repoRoot || KB_SYNC_ROOT;
  const debounceMs = options.debounceMs ?? (config.ingest_debounce_seconds * 1000);
  const doCommit = options.commit ?? false;

  const completedDir = options.completedDir || path.join(driveRoot, '03_grok_completed');
  const mobileInboxDir = options.mobileInboxDir || path.join(driveRoot, 'mobile-inbox');
  const gapsOutDir = path.join(driveRoot, '01_actionable_gaps');
  const archiveCompletedDir = options.archiveCompletedDir || path.join(driveRoot, '04_archive', 'completed');
  const archiveMobileInboxDir = options.archiveMobileInboxDir || path.join(driveRoot, '04_archive', 'mobile-inbox');
  const archiveGapsDir = path.join(driveRoot, '04_archive', 'gaps');
  const archiveRejectedDir = options.archiveRejectedDir || path.join(driveRoot, '04_archive', 'rejected');
  const locksDir = options.locksDir || path.join(driveRoot, '_locks');

  ensureDir(archiveCompletedDir);
  ensureDir(archiveMobileInboxDir);
  ensureDir(archiveGapsDir);
  ensureDir(archiveRejectedDir);
  ensureDir(locksDir);

  let ingestedCount = 0;
  let mobileIngestedCount = 0;
  const touchedFiles = [];

  // Lazily open DriveFS SQLite metadata DB(s) once per ingest pass and close in finally.
  let driveFsHandlesPromise = null;
  const getDriveFsHandles = () => {
    if (!driveFsHandlesPromise) {
      driveFsHandlesPromise = openDriveFsHandles();
    }
    return driveFsHandlesPromise;
  };

  // Pre-flight: Proactively sweep stale ingestion locks across workspace
  try {
    sweepStaleLocks({ rootDir: repoRoot });
  } catch (sweeperErr) {
    console.warn('[WARN] Stale lock pre-flight sweep encountered non-blocking warning:', sweeperErr.message);
  }

  try {
    // ==========================================
    // 1. Ingest Scheduled GAP RFC Findings
    // ==========================================
    if (fs.existsSync(completedDir)) {
      const allFiles = fs.readdirSync(completedDir).map(f => path.join(completedDir, f)).filter(f => fs.statSync(f).isFile());
      const candidateFiles = allFiles.filter(f => !f.endsWith('.ready'));

      const stableFiles = await batchDebounceFiles(candidateFiles, debounceMs);

      for (const filePath of stableFiles) {
        const filename = path.basename(filePath);
        let rawContent = '';
        const isGDoc = filePath.endsWith('.gdoc');

        if (isGDoc) {
          const docId = await resolveGoogleDocId(filePath, { getDriveFsHandles });
        if (docId) {
          const docRes = await fetchGoogleDocResult(docId, options);
          if (docRes.content) {
            rawContent = docRes.content;
          } else if (docRes.retryableFailure) {
            console.warn(`[WARN] Transient GDoc fetch failure for ${filename} (${docId}); leaving in inbox for retry.`);
            continue;
          }
        }
        if (!rawContent) {
          try { rawContent = fs.readFileSync(filePath, 'utf8'); } catch {}
        }
      } else {
        try {
          rawContent = fs.readFileSync(filePath, 'utf8');
        } catch {
          continue;
        }
      }

      const sidecarPath = filePath.replace(/\.[^.]+$/, '') + '.ready';
      const hasSidecar = fs.existsSync(sidecarPath);

      let validation = validateFinding(rawContent);
      const readySignal = detectReadySignal({ filename, hasSidecar, frontmatter: validation.frontmatter });

      if (!readySignal) continue;

      if (!validation.valid) {
        const utcSuffix = new Date().toISOString().replace(/[:.]/g, '-');
        fs.renameSync(filePath, path.join(archiveRejectedDir, `${filename}.${utcSuffix}`));
        if (hasSidecar) fs.unlinkSync(sidecarPath);
        continue;
      }

      const { gap_id } = validation.frontmatter;
      const rfcFile = path.join(rfcDir, `rfc-${gap_id.toLowerCase()}.md`);
      
      let rfcContent = fs.existsSync(rfcFile) ? fs.readFileSync(rfcFile, 'utf8') : `# RFC: ${gap_id}\n\n`;

      const findingMarker = `<!-- finding_id: ${validation.finding_id} -->`;
      if (rfcContent.includes(findingMarker)) {
        // Idempotent skip: already ingested, just archive
        const utcSuffix = new Date().toISOString().replace(/[:.]/g, '-');
        fs.renameSync(filePath, path.join(archiveCompletedDir, `${filename}.${utcSuffix}`));
        if (hasSidecar) fs.unlinkSync(sidecarPath);
        continue;
      }

      const evidenceBlock = `\n## Candidate Evidence: Remote Agent Finding (${new Date().toISOString()})\n${findingMarker}\n- **Agent Origin**: \`${validation.frontmatter.agent_origin || 'unknown'}\`\n- **Verdict**: \`${validation.frontmatter.verdict || 'UNSPECIFIED'}\`\n- **Verification Status**: \`inferred\`\n- **Provenance**: \`remote_agent_finding\` (\`not_primary_evidence: true\`)\n\n### Findings Summary\n${validation.body}\n`;

      fs.writeFileSync(rfcFile, rfcContent + evidenceBlock, 'utf8');
      updateRegistryRow(registryPath, gap_id);

      if (fs.existsSync(logPath)) {
        fs.appendFileSync(logPath, `\n- [${new Date().toISOString()}] Ingested remote finding ${validation.finding_id} for ${gap_id}`);
      }
      touchedFiles.push(rfcFile, registryPath);

      // Move to archive
      const utcSuffix = new Date().toISOString().replace(/[:.]/g, '-');
      fs.renameSync(filePath, path.join(archiveCompletedDir, `${filename}.${utcSuffix}`));
      if (hasSidecar) fs.unlinkSync(sidecarPath);

      // Archive matching gap card in 01
      const outboundCard = path.join(gapsOutDir, `${gap_id}.md`);
      if (fs.existsSync(outboundCard)) {
        fs.renameSync(outboundCard, path.join(archiveGapsDir, `${gap_id}.${utcSuffix}.md`));
        const outReady = path.join(gapsOutDir, `${gap_id}.ready`);
        if (fs.existsSync(outReady)) fs.unlinkSync(outReady);
      }

      // Release lease
      if (fs.existsSync(locksDir)) {
        const locks = fs.readdirSync(locksDir).filter(f => f.startsWith(gap_id));
        for (const l of locks) {
          try { fs.unlinkSync(path.join(locksDir, l)); } catch {}
        }
      }

      ingestedCount++;
    }
  }

  // ==========================================
  // 2. Ingest Unscheduled Mobile & Copilot Inbox Drops
  // ==========================================
  const defaultOneDriveInbox = path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Copilot', 'inbox');
  const defaultOneDriveArchive = path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Copilot', 'archive');
  const defaultCoworkInbox = path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Documents', 'Cowork', 'inbox');
  const defaultCoworkArchive = path.join(process.env.USERPROFILE || 'C:/Users/soren', 'OneDrive', 'Documents', 'Cowork', 'archive');
  const oneDriveInboxDir = options.oneDriveInboxDir || config.onedrive_inbox_root || defaultOneDriveInbox;
  const oneDriveArchiveDir = options.oneDriveArchiveDir || config.onedrive_archive_root || defaultOneDriveArchive;
  const coworkInboxDir = options.coworkInboxDir || config.cowork_inbox_root || defaultCoworkInbox;
  const coworkArchiveDir = options.coworkArchiveDir || config.cowork_archive_root || defaultCoworkArchive;

  const inboxSources = options.inboxSources || (
    options.mobileInboxDir && !options.includeAllInboxes
      ? [{ inboxDir: mobileInboxDir, archiveDir: archiveMobileInboxDir, name: 'gdrive-mobile-inbox' }]
      : [
          { inboxDir: mobileInboxDir, archiveDir: archiveMobileInboxDir, name: 'gdrive-mobile-inbox' },
          { inboxDir: coworkInboxDir, archiveDir: coworkArchiveDir, name: 'cowork-inbox' },
          { inboxDir: oneDriveInboxDir, archiveDir: oneDriveArchiveDir, name: 'onedrive-copilot-inbox' }
        ]
  );

    await Promise.all(inboxSources.map(async (source) => {
      if (!fs.existsSync(source.inboxDir)) return;
      ensureDir(source.archiveDir);

      const safeLockRoot = ensureDir(locksDir) ? locksDir : path.join(repoRoot, '.locks');
      const inboxLockPath = path.join(safeLockRoot, `${source.name}.inbox.lock`);

      await withInboxLock(inboxLockPath, async () => {
        const allMobileFiles = fs.readdirSync(source.inboxDir).map(f => path.join(source.inboxDir, f)).filter(f => fs.statSync(f).isFile());
        const candidateMobileFiles = allMobileFiles.filter(f => !f.endsWith('.ready'));

        const stableMobileFiles = await batchDebounceFiles(candidateMobileFiles, debounceMs);

        for (const filePath of stableMobileFiles) {
          if (!fs.existsSync(filePath)) continue;
          const filename = path.basename(filePath);

          if (isAudioFile(filePath)) {
            try {
              const res = await ingestAudioDrop({
                filePath,
                archiveDir: source.archiveDir,
                conversationsDir,
                logPath,
                transcribe: options.transcribe,
                sourceName: source.name
              });
              if (res.status === 'failed') {
                console.warn(`[WARN] Audio drop ${filename} left in inbox for retry: ${res.error}`);
              } else {
                if (res.status === 'ingested') touchedFiles.push(res.notePath);
                mobileIngestedCount++;
              }
            } catch (audioErr) {
              console.warn(`[WARN] Audio drop ${filename} failed, left in inbox: ${audioErr.message}`);
            }
            continue;
          }

          let rawContent = '';
          const isGDoc = filePath.endsWith('.gdoc');

          if (isGDoc) {
            const docId = await resolveGoogleDocId(filePath, { getDriveFsHandles });
            if (docId) {
              const docRes = await fetchGoogleDocResult(docId, options);
              if (docRes.content) {
                rawContent = docRes.content;
              } else if (docRes.retryableFailure) {
                console.warn(`[WARN] Transient GDoc fetch failure for ${filename} (${docId}); leaving in inbox for retry.`);
                continue;
              }
            }
            if (!rawContent) {
              try { rawContent = fs.readFileSync(filePath, 'utf8'); } catch {}
            }
          } else {
            try {
              rawContent = fs.readFileSync(filePath, 'utf8');
            } catch {
              continue;
            }
          }

          const validation = validateMobileInboxDrop(rawContent, filename);
          const utcSuffix = new Date().toISOString().replace(/[:.]/g, '-');

          if (!validation.valid) {
            if (fs.existsSync(filePath)) {
              try {
                fs.renameSync(filePath, path.join(archiveRejectedDir, `${filename}.${utcSuffix}`));
              } catch {
                try { fs.unlinkSync(filePath); } catch {}
              }
            }
            continue;
          }

          const { date, slug, frontmatter, body, content_sha256 } = validation;
          const actionId = qualifyActionId(frontmatter, slug, filename);
          if (actionId === null) {
            fs.renameSync(filePath, path.join(archiveRejectedDir, `${filename}.${utcSuffix}`));
            continue;
          }
          const targetTopic = frontmatter.topic || 'default';
          const targetDir = resolveTopicTargetDir({
            topic: targetTopic,
            date,
            KB_SYNC_ROOT,
            conversationsDir,
            customTargets: options.topicTargets || {}
          });
          ensureDir(targetDir);

          let targetFile = path.join(targetDir, `${slug}.md`);

          // Idempotency and conflict handling
          if (fs.existsSync(targetFile)) {
            const existingContent = fs.readFileSync(targetFile, 'utf8');
            if (existingContent.includes(content_sha256)) {
              // Idempotent skip: identical content already in place
              if (fs.existsSync(filePath)) {
                try { fs.renameSync(filePath, path.join(source.archiveDir, `${filename}.${utcSuffix}`)); } catch {}
              }
              mobileIngestedCount++;
              continue;
            }
            // Conflict with different content: use collision suffix
            const timeSuffix = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
            targetFile = path.join(targetDir, `${slug}.${timeSuffix}.md`);
          }

          const docContent = `---\nsource: ${frontmatter.source || 'grok'}\nskill: ${frontmatter.skill || 'drive-it'}\ntopic: ${frontmatter.topic || 'general'}\naction_type: ${frontmatter.action_type || 'antigravity_triage'}\n${frontmatter.intent ? `intent: ${JSON.stringify(String(frontmatter.intent))}\n` : ''}title: "${(frontmatter.title || slug).replace(/"/g, '\\"')}"\n${actionId ? `id: ${JSON.stringify(actionId)}\naction_id: ${JSON.stringify(actionId)}\n` : ''}created: ${frontmatter.created || new Date().toISOString()}\nfolder_id: ${frontmatter.folder_id || ''}\nstatus: drop\nprovenance_type: mobile_inbox_drop\ncontent_sha256: ${content_sha256}\n---\n\n${body}\n`;

          writeFileAtomic(targetFile, docContent);
          touchedFiles.push(targetFile);

          if (fs.existsSync(logPath)) {
            fs.appendFileSync(logPath, `\n- [${new Date().toISOString()}] Ingested mobile drop ${filename} (${source.name}) into ${targetTopic}/${date}/${path.basename(targetFile)}`);
          }

          // Archive source drop
          if (fs.existsSync(filePath)) {
            try { fs.renameSync(filePath, path.join(source.archiveDir, `${filename}.${utcSuffix}`)); } catch {}
          }

          mobileIngestedCount++;
        }
      });
    }));
  } finally {
    if (driveFsHandlesPromise) {
      closeDriveFsHandles(await driveFsHandlesPromise);
    }
  }

  // Git commit if requested
  if (doCommit && touchedFiles.length > 0) {
    if (fs.existsSync(path.join(repoRoot, '.git', 'MERGE_HEAD'))) {
      throw new Error('Cannot commit: .git/MERGE_HEAD exists');
    }
    try {
      const uniqueTouched = Array.from(new Set(touchedFiles));
      if (fs.existsSync(logPath)) uniqueTouched.push(logPath);
      const stageArgs = uniqueTouched.map(f => `"${f}"`).join(' ');
      execSync(`git add -- ${stageArgs} && git commit --only -- ${stageArgs} -m "chore(trm): ingest drive findings and mobile drops"`, {
        cwd: repoRoot,
        stdio: 'pipe',
        windowsHide: true
      });
    } catch (err) {
      throw new Error(`Git commit failed: ${err.message}`);
    }
  }

  return {
    ingestedCount,
    mobileIngestedCount,
    total: ingestedCount + mobileIngestedCount
  };
}

if (process.argv[1] && process.argv[1].endsWith('trm-ingest-drive.mjs')) {
  ingestDriveFindings().then(res => {
    const summary = res.mobileIngestedCount > 0 
      ? `Ingested ${res.ingestedCount} GAP findings and ${res.mobileIngestedCount} mobile inbox drops (${res.total} total).`
      : `Ingested ${res.ingestedCount} findings.`;
    console.log(`[trm-ingest-drive] ${summary}`);
  }).catch(err => {
    console.error('[trm-ingest-drive] Error:', err);
    process.exit(1);
  });
}

