#!/usr/bin/env node
/**
 * scripts/pipeline/archive-rolling-docs.mjs
 *
 * 14-day rolling retention archiver for `research-gaps` fallback docs:
 * - TRM Operational Gaps & Synthesis.md
 * - Operational Ideas Harvest — Rolling Log.md
 *
 * Moves date-headed entries older than retentionDays (default: 14) into
 * monthly archive files (`<basename> — Archive YYYY-MM.md`) in the same
 * directory (or a custom archiveDir), deduplicating by entry heading so
 * repeated runs are idempotent and never lose historical entries.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from '../../core/atomic-write.mjs';
import { acquireLock } from '../../modules/trm/storage/transaction-manager.mjs';
import { findLocalFileCandidates } from './sync-rolling-ledgers.mjs';

export const DEFAULT_RETENTION_DAYS = 14;
export const DEFAULT_ROLLING_DOCS = [
  'TRM Operational Gaps & Synthesis.md',
  'Operational Ideas Harvest — Rolling Log.md',
];

const ENTRY_HEADING_RE = /^(#{2,3})\s+.*?\b(\d{4}-\d{2}-\d{2})\b.*$/;

/**
 * Splits a rolling markdown doc into preamble + date-headed entry blocks.
 * Any entry whose heading does not contain YYYY-MM-DD stays attached to the
 * preceding block (or preamble if before the first dated entry).
 */
export function parseRollingDocEntries(content) {
  const normalized = String(content || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const preambleLines = [];
  const entries = [];
  let current = null;

  for (const line of lines) {
    const match = line.match(ENTRY_HEADING_RE);
    if (match) {
      if (current) entries.push(current);
      current = {
        date: match[2],
        month: match[2].slice(0, 7),
        heading: line.trim(),
        lines: [line],
      };
    } else if (current) {
      current.lines.push(line);
    } else {
      preambleLines.push(line);
    }
  }
  if (current) entries.push(current);

  return {
    preamble: preambleLines.join('\n').trimEnd(),
    entries: entries.map((e) => ({
      date: e.date,
      month: e.month,
      heading: e.heading,
      text: e.lines.join('\n').trimEnd(),
    })),
  };
}

export function archiveFilenameFor(docFileName, month) {
  const base = docFileName.replace(/\.md$/i, '');
  return `${base} — Archive ${month}.md`;
}

/**
 * Archives entries strictly older than `retentionDays` days before `now`.
 */
export function archiveRollingDoc(docPath, options = {}) {
  const retentionDays = options.retentionDays ?? DEFAULT_RETENTION_DAYS;
  const dryRun = Boolean(options.dryRun);
  const now = options.now ? new Date(options.now) : new Date();
  if (Number.isNaN(now.getTime())) {
    throw new Error(`Invalid reference date: ${options.now}`);
  }
  const cutoffDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  cutoffDate.setUTCDate(cutoffDate.getUTCDate() - retentionDays);
  const cutoffIso = cutoffDate.toISOString().slice(0, 10);

  if (!fs.existsSync(docPath)) {
    return { docPath, skipped: true, reason: 'missing', keptCount: 0, archivedCount: 0, archivesWritten: [] };
  }

  if (path.extname(docPath).toLowerCase() === '.gdoc') {
    return {
      docPath,
      skipped: true,
      reason: 'native_gdoc_stub (cannot rewrite native Google Doc in-place; export/archive via Drive API or store as raw .md)',
      keptCount: 0,
      archivedCount: 0,
      archivesWritten: [],
    };
  }

  const docLock = acquireLock(`${docPath}.lock`);
  try {
    const raw = fs.readFileSync(docPath, 'utf8');
    const { preamble, entries } = parseRollingDocEntries(raw);
    const kept = [];
    const toArchiveByMonth = new Map();

    for (const entry of entries) {
      if (entry.date < cutoffIso) {
        if (!toArchiveByMonth.has(entry.month)) toArchiveByMonth.set(entry.month, []);
        toArchiveByMonth.get(entry.month).push(entry);
      } else {
        kept.push(entry);
      }
    }

    const archivedCount = [...toArchiveByMonth.values()].reduce((acc, list) => acc + list.length, 0);
    if (archivedCount === 0) {
      return { docPath, skipped: false, cutoffIso, keptCount: kept.length, archivedCount: 0, archivesWritten: [] };
    }

    const archiveDir = options.archiveDir || path.dirname(docPath);
    const docFileName = path.basename(docPath);
    const archivesWritten = [];

    for (const [month, monthEntries] of [...toArchiveByMonth.entries()].sort()) {
      const archivePath = path.join(archiveDir, archiveFilenameFor(docFileName, month));
      const archiveLock = acquireLock(`${archivePath}.lock`);
      try {
        const existingRaw = fs.existsSync(archivePath) ? fs.readFileSync(archivePath, 'utf8') : '';
        const existingHeadings = new Set(parseRollingDocEntries(existingRaw).entries.map((e) => e.heading));
        const newEntries = monthEntries.filter((e) => !existingHeadings.has(e.heading));

        if (newEntries.length > 0) {
          const header = existingRaw.trim()
            ? existingRaw.trimEnd()
            : `# ${docFileName.replace(/\.md$/i, '')} — Archive ${month}`;
          const nextArchive = `${header}\n\n${newEntries.map((e) => e.text).join('\n\n')}\n`;
          if (!dryRun) {
            fs.mkdirSync(archiveDir, { recursive: true });
            writeFileAtomic(archivePath, nextArchive);
          }
          archivesWritten.push({ archivePath, month, addedCount: newEntries.length });
        }
      } finally {
        archiveLock.release();
      }
    }

    const nextActiveParts = [];
    if (preamble) nextActiveParts.push(preamble);
    for (const entry of kept) nextActiveParts.push(entry.text);
    const nextActive = `${nextActiveParts.join('\n\n')}\n`;

    if (!dryRun) {
      writeFileAtomic(docPath, nextActive);
    }

    return {
      docPath,
      skipped: false,
      cutoffIso,
      keptCount: kept.length,
      archivedCount,
      archivesWritten,
      dryRun,
    };
  } finally {
    docLock.release();
  }
}

export function runRollingDocsRetention(options = {}) {
  const docs = options.docs || DEFAULT_ROLLING_DOCS;
  const cacheFallbackDir = path.resolve('.kb_cache/research-gaps');
  const candidateRoots = options.dir ? [options.dir] : [cacheFallbackDir];
  return docs.map((fileName) => {
    const directPath = options.dir ? path.join(options.dir, fileName) : null;
    if (directPath && fs.existsSync(directPath)) {
      return archiveRollingDoc(directPath, options);
    }
    const resolved = options.dir
      ? findLocalFileCandidates({ folderName: '', fileName }, candidateRoots)
      : findLocalFileCandidates({ folderName: 'research-gaps', fileName }, candidateRoots);
    const defaultTarget = fs.existsSync('G:/My Drive')
      ? path.join('G:/My Drive/research-gaps', fileName)
      : path.join(cacheFallbackDir, fileName);
    const targetPath = resolved || directPath || defaultTarget;
    return archiveRollingDoc(targetPath, options);
  });
}

function parseArgs(argv) {
  const opts = { dryRun: false, retentionDays: DEFAULT_RETENTION_DAYS };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--dir' && argv[i + 1]) opts.dir = argv[++i];
    else if (a === '--retention-days' && argv[i + 1]) opts.retentionDays = Number(argv[++i]);
    else if (a === '--now' && argv[i + 1]) opts.now = argv[++i];
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const results = runRollingDocsRetention(opts);
  for (const r of results) {
    if (r.skipped) {
      console.log(`[ARCHIVE-ROLLING] SKIP ${r.docPath} (${r.reason})`);
    } else {
      console.log(`[ARCHIVE-ROLLING] ${r.dryRun ? 'DRY-RUN ' : ''}${path.basename(r.docPath)}: kept=${r.keptCount} archived=${r.archivedCount} cutoff=${r.cutoffIso}`);
    }
  }
}
