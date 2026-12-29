#!/usr/bin/env node
/**
 * Backlog tier for the research gap registry. `- [~]` gaps are neither open nor
 * resolved: no job works on them until they are promoted.
 *
 *   node scripts/trm-gap-backlog.mjs --demote <file>   resolved gaps to the backlog; one gap per line,
 *                                                      as in the registry without checkbox and RFC link
 *   node scripts/trm-gap-backlog.mjs --promote <n>     next n backlog gaps to the front of the queue
 *
 * Dry run unless --apply is given. Option: --repo <dir> (default: current directory)
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseGapItems, rfcHasFindings, rfcSlugForGap, stripRfcLink } from '../modules/trm/gap-triage-engine.mjs';
import { acquireLock } from '../modules/trm/storage/transaction-manager.mjs';
import { writeFileAtomic } from '../core/atomic-write.mjs';

const QUEUE_HEADING = '## Active Research Gaps';
const gapText = (line) => stripRfcLink(line.replace(/^\s*-\s*\[.\]\s*/, '')).trim();

/** Runs `fn` on the registry's lines under the registry lock; writes what it returns when `apply` is set. */
function editRegistry(gapsPath, apply, fn) {
  const lock = acquireLock(`${gapsPath}.lock`);
  try {
    const content = fs.readFileSync(gapsPath, 'utf8');
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const { lines, result } = fn(content.split(/\r?\n/), content);
    if (apply) writeFileAtomic(gapsPath, lines.join(eol));
    return result;
  } finally {
    lock.release();
  }
}

/** The status line of an RFC that was marked resolved without any research. */
const clearResolved = (rfc) => rfc
  .replace(/^status:\s*"?resolved"?/m, 'status: "draft"')
  .replace(/^resolved_(?:at|by):.*\r?\n/gm, '');

export function demoteGaps(gapsPath, texts, { repoRoot, apply = false }) {
  return editRegistry(gapsPath, apply, (lines, content) => {
    const wanted = new Map();
    for (const text of texts) wanted.set(text, (wanted.get(text) ?? 0) + 1);
    const hasFindings = [];
    const rfcEdits = new Map();
    const rfcLocks = new Map();
    let demoted = 0;
    try {
      const updated = lines.map((line) => {
        const text = gapText(line);
        if (!/^- \[[xX]\]/.test(line) || !wanted.get(text)) return line;
        wanted.set(text, wanted.get(text) - 1);

        const file = path.join(repoRoot, 'wiki', 'research', `${rfcSlugForGap(parseGapItems(line)[0])}.md`);
        if (fs.existsSync(file)) {
          if (!rfcLocks.has(file)) rfcLocks.set(file, acquireLock(`${file}.lock`));
          const rfc = fs.readFileSync(file, 'utf8');
          const draft = clearResolved(rfc);
          if (rfcHasFindings(draft)) {
            hasFindings.push(text);
            return line;
          }
          // Otherwise the promoted gap would link to a resolved RFC and be closed again.
          if (draft !== rfc) rfcEdits.set(file, draft);
        }
        demoted++;
        return line.replace(/^- \[[xX]\]/, '- [~]').replace(/\(Resolved: (?=[^()]*(?:\([^)]*\))?\)\s*$)/, '(Drafted: ');
      });

      let backupPath = null;
      if (apply && demoted > 0) {
        const backupDir = path.join(repoRoot, '.kb_cache', 'backups');
        fs.mkdirSync(backupDir, { recursive: true });
        backupPath = path.join(backupDir, `${path.basename(gapsPath)}.${new Date().toISOString().replace(/[:.]/g, '-')}.bak`);
        fs.writeFileSync(backupPath, content, { flag: 'wx' });
        for (const [file, rfc] of rfcEdits) writeFileAtomic(file, rfc);
      }
      const notFound = [...wanted].flatMap(([text, count]) => Array(count).fill(text));
      return { lines: updated, result: { demoted, notFound, hasFindings, rfcsReset: rfcEdits.size, backupPath } };
    } finally {
      for (const lock of rfcLocks.values()) lock.release();
    }
  });
}

const NON_PROMOTABLE_TAG = /\[(FACT|ARCHIVE|REPAIR)\]/;

export function promoteGaps(gapsPath, count, { apply = false, maxActive = Infinity } = {}) {
  return editRegistry(gapsPath, apply, (lines) => {
    const heading = lines.indexOf(QUEUE_HEADING);
    if (heading === -1) throw new Error(`"${QUEUE_HEADING}" not found in ${gapsPath}`);
    const isBacklog = (line) => line.startsWith('- [~]');
    const activeLines = lines.filter((line) => /^- \[[ /]\]/.test(line));
    if (activeLines.length >= maxActive) {
      return { lines, result: { promoted: 0, remaining: lines.filter(isBacklog).length, active: activeLines.length, pausedByMaxActive: maxActive } };
    }
    const allowance = Number.isFinite(maxActive) ? Math.min(count, maxActive - activeLines.length) : count;
    const queued = new Set(activeLines.map(gapText));
    const promoted = [];
    const rest = lines.filter((line) => {
      const text = gapText(line);
      if (!isBacklog(line) || NON_PROMOTABLE_TAG.test(line) || promoted.length >= allowance || queued.has(text)) return true;
      queued.add(text);
      promoted.push(`- [ ] ${text}`);
      return false;
    });
    // Jobs work through the registry from the top, so position is priority.
    const start = rest.indexOf(QUEUE_HEADING) + 1;
    rest.splice(rest[start] === '' ? start + 1 : start, 0, ...promoted);
    return { lines: rest, result: { promoted: promoted.length, remaining: rest.filter(isBacklog).length } };
  });
}

function main(argv) {
  const value = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const repoRoot = path.resolve(value('--repo') ?? '.');
  const gapsPath = path.join(repoRoot, 'trm-research-gaps.md');
  const apply = argv.includes('--apply');
  let result;
  if (value('--demote')) {
    const texts = fs.readFileSync(value('--demote'), 'utf8').split(/\r?\n/).filter(Boolean);
    const { notFound, hasFindings, ...counts } = demoteGaps(gapsPath, texts, { repoRoot, apply });
    result = { ...counts, notFound: notFound.length, hasFindings: hasFindings.length };
  } else if (/^\d+$/.test(value('--promote') ?? '')) {
    const maxActiveRaw = value('--max-active');
    const maxActive = /^\d+$/.test(maxActiveRaw ?? '') ? Number(maxActiveRaw) : Infinity;
    result = promoteGaps(gapsPath, Number(value('--promote')), { apply, maxActive });
  } else {
    throw new Error('Use --demote <file> or --promote <n>');
  }
  console.log(`[trm-gap-backlog] ${apply ? 'Applied' : 'Dry run'}: ${JSON.stringify(result)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
