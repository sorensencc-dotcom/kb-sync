#!/usr/bin/env node
/**
 * Gives every open gap its own RFC file, and reports resolved gaps whose RFC is
 * about a different gap. Older RFC filenames could be shared by several gaps.
 *
 *   node scripts/trm-migrate-rfc-filenames.mjs            dry run (default)
 *   node scripts/trm-migrate-rfc-filenames.mjs --apply    back up the registry, then migrate
 *   node scripts/trm-migrate-rfc-filenames.mjs --audit    report on resolved gaps (read-only)
 *   node scripts/trm-migrate-rfc-filenames.mjs --restore-resolved [--apply]
 *       give resolved gaps their own resolved RFC back from git history
 *
 * Options: --repo <dir> (default: current directory), --json
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseGapItems, rfcHasFindings, rfcSlugForGap } from '../modules/trm/gap-triage-engine.mjs';
import { acquireLock } from '../modules/trm/storage/transaction-manager.mjs';
import { writeFileAtomic } from '../core/atomic-write.mjs';

const MIN_PREFIX = 40;
const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const rfcStatus = (content) => content.match(/^status:\s*"?([\w-]+)/m)?.[1] ?? 'unknown';
const isPerGapRfc = (link) => path.posix.basename(link).startsWith('rfc-gap-');

/** True when the RFC's problem statement is this gap's text. Some registry lines are cut short. */
function describesGap(content, gap) {
  const section = content.replace(/\r\n/g, '\n').match(/^## 1\..*\n([\s\S]*?)(?=\n## |$(?![\s\S]))/m)?.[1];
  if (!section) return false;
  const stated = normalize(section);
  const wanted = normalize(gap.description || gap.title);
  if (!stated || !wanted) return false;
  return stated === wanted
    || (wanted.length >= MIN_PREFIX && stated.includes(wanted))
    || (stated.length >= MIN_PREFIX && wanted.startsWith(stated));
}

/** Returns a function that lists an RFC's committed contents on any branch, newest first. */
export function gitHistory(repoRoot) {
  const git = (args, input) => execFileSync('git', args, {
    cwd: repoRoot, input, maxBuffer: 1024 * 1024 * 1024, windowsHide: true
  });
  let blobsByPath;
  let contentByBlob;
  // One git process per file is too slow on Windows, so load all versions at once.
  const load = () => {
    blobsByPath = new Map();
    contentByBlob = new Map();
    const log = git(['-c', 'core.quotePath=false', 'log', '--all', '--format=', '--raw', '--no-abbrev', '--no-renames', '--', 'wiki/research']);
    for (const line of log.toString('utf8').split('\n')) {
      const match = line.match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\t(.+)$/);
      if (!match || /^0+$/.test(match[1])) continue;
      if (!blobsByPath.has(match[2])) blobsByPath.set(match[2], new Set());
      blobsByPath.get(match[2]).add(match[1]);
      contentByBlob.set(match[1], '');
    }
    const output = git(['cat-file', '--batch'], [...contentByBlob.keys()].join('\n'));
    for (let offset = 0; offset < output.length;) {
      const headerEnd = output.indexOf('\n', offset);
      const [blob, type, size] = output.toString('utf8', offset, headerEnd).split(' ');
      if (type !== 'blob') throw new Error(`Cannot read ${blob} from git history: ${type}`);
      const end = headerEnd + 1 + Number(size);
      contentByBlob.set(blob, output.toString('utf8', headerEnd + 1, end));
      offset = end + 1;
    }
  };
  return (relPath) => {
    if (!blobsByPath) load();
    return [...(blobsByPath.get(relPath) ?? [])].map((blob) => contentByBlob.get(blob));
  };
}

function readRegistry(content, repoRoot) {
  const files = new Map();
  const read = (link) => {
    if (!files.has(link)) {
      const file = path.resolve(repoRoot, link);
      files.set(link, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
    }
    return files.get(link);
  };
  const gaps = parseGapItems(content).map((gap) => ({
    ...gap,
    link: [...gap.raw.matchAll(/\[RFC\]\(([^)]+)\)/g)].at(-1)?.[1]
  })).filter((gap) => gap.link);
  return { gaps, read };
}

/** Resolved gaps that point at another gap's RFC, with the committed versions of their own RFC. */
function findOverwritten(gaps, read, history) {
  return gaps
    .filter((gap) => gap.status === 'resolved' && isPerGapRfc(gap.link))
    .filter((gap) => read(gap.link) !== null && !describesGap(read(gap.link), gap))
    .map((gap) => ({ gap, earlier: history(gap.link).filter((old) => describesGap(old, gap)) }));
}

const isResolvedRfc = (content) => rfcStatus(content) === 'resolved';
const relink = (gap, to) => gap.raw.replaceAll(`](${gap.link})`, () => `](${to})`);
const withTopic = (rfc, slug) => rfc.replace(/^topic:.*$/m, () => `topic: "${slug}"`);

function freshDraft(gap, slug) {
  const title = JSON.stringify(`RFC: ${gap.id} - ${gap.title}`);
  return `---
title: ${title}
category: "research"
topic: "${slug}"
gap_id: "${gap.id}"
status: "draft"
created_at: "${new Date().toISOString()}"
citations: []
---

# RFC: ${gap.id} - ${gap.title}

## 1. Problem Statement & Context
${gap.description || gap.title}

## 2. Evidence Grounding & Cache Findings
- *This gap used to share an RFC file with another gap. No earlier draft was found, so it needs new research.*
`;
}

/** Works out which open gaps need their own RFC file. Does not write. */
export function planRfcMigration(content, { repoRoot, history = gitHistory(repoRoot) }) {
  const { gaps, read } = readRegistry(content, repoRoot);
  const users = new Map();
  for (const { link } of gaps) users.set(link, (users.get(link) ?? 0) + 1);

  const moves = [];
  for (const gap of gaps) {
    if (gap.status !== 'in-progress' || users.get(gap.link) < 2 || !isPerGapRfc(gap.link)) continue;
    const current = read(gap.link);
    if (current && describesGap(current, gap)) continue;

    const slug = rfcSlugForGap(gap);
    const to = path.posix.join(path.posix.dirname(gap.link), `${slug}.md`);
    if (to === gap.link) continue;
    const move = { gap, from: gap.link, to, line: relink(gap, to) };
    if (read(to) !== null) {
      moves.push({ ...move, source: 'existing', rfc: null, status: rfcStatus(read(to)) });
      continue;
    }
    const earlier = history(gap.link).filter((old) => describesGap(old, gap));
    const restored = earlier.find(rfcHasFindings) ?? earlier[0];
    const rfc = restored ? withTopic(restored, slug) : freshDraft(gap, slug);
    moves.push({ ...move, source: restored ? 'history' : 'new-draft', rfc, status: rfcStatus(rfc) });
  }
  return { moves };
}

/**
 * Works out which resolved gaps can get their own resolved RFC back from git
 * history. Does not write. `skipped` lists gaps whose new filename belongs to
 * an unresolved gap or RFC: a resolved file there could close that gap.
 */
export function planResolvedRestore(content, { repoRoot, history = gitHistory(repoRoot) }) {
  const { gaps, read } = readRegistry(content, repoRoot);
  const unresolvedSlugs = new Set(parseGapItems(content).filter((gap) => gap.status !== 'resolved').map(rfcSlugForGap));
  const moves = [];
  const skipped = [];
  for (const { gap, earlier } of findOverwritten(gaps, read, history)) {
    const restored = earlier.find(isResolvedRfc);
    if (!restored) continue;
    const slug = rfcSlugForGap(gap);
    const to = path.posix.join(path.posix.dirname(gap.link), `${slug}.md`);
    const existing = read(to);
    if (unresolvedSlugs.has(slug) || (existing !== null && !(isResolvedRfc(existing) && describesGap(existing, gap)))) {
      skipped.push({ gap, from: gap.link, to });
      continue;
    }
    const rfc = existing === null ? withTopic(restored, slug) : null;
    moves.push({ gap, from: gap.link, to, line: relink(gap, to), source: rfc ? 'history' : 'existing', rfc, status: 'resolved' });
  }
  return { moves, skipped };
}

/** Moves open gaps to their own RFC files. */
export const applyRfcMigration = (gapsPath, options) => applyPlan(gapsPath, options, planRfcMigration);

/** Restores overwritten RFCs of resolved gaps. */
export const applyResolvedRestore = (gapsPath, options) => applyPlan(gapsPath, options, planResolvedRestore);

/** Backs up the registry, writes the new RFC files, then updates the registry links. */
function applyPlan(gapsPath, options, plan) {
  const lock = acquireLock(`${gapsPath}.lock`);
  try {
    const content = fs.readFileSync(gapsPath, 'utf8');
    const { moves, skipped = [] } = plan(content, options);
    if (moves.length === 0) return { backupPath: null, moves, skipped };
    // Ignored by git, so sync jobs do not commit the backup.
    const backupDir = path.join(options.repoRoot, '.kb_cache', 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDir, `${path.basename(gapsPath)}.${stamp}.bak`);
    fs.writeFileSync(backupPath, content, { flag: 'wx' });
    for (const { to, rfc } of moves) {
      if (rfc !== null) writeFileAtomic(path.resolve(options.repoRoot, to), rfc);
    }
    const newLines = new Map(moves.map((move) => [move.gap.raw, move.line]));
    writeFileAtomic(gapsPath, content.split(/(\r?\n)/).map((part) => newLines.get(part) ?? part).join(''));
    return { backupPath, moves, skipped };
  } finally {
    lock.release();
  }
}

/**
 * Checks whether each resolved gap's RFC is about that gap. For `other-gap`
 * rows, `history` says if a committed version was: `resolved`, `draft` or `none`.
 */
export function auditResolvedGaps(content, { repoRoot, history = gitHistory(repoRoot) }) {
  const { gaps, read } = readRegistry(content, repoRoot);
  const overwritten = new Map(findOverwritten(gaps, read, history).map(({ gap, earlier }) => [gap, earlier]));
  return gaps.filter((gap) => gap.status === 'resolved').map((gap) => {
    const current = read(gap.link);
    const row = { id: gap.localId, title: gap.title, description: gap.description, link: gap.link };
    if (current === null) return { ...row, verdict: 'missing-file' };
    if (!isPerGapRfc(gap.link)) return { ...row, verdict: 'overview', status: rfcStatus(current) };
    const earlier = overwritten.get(gap);
    if (!earlier) return { ...row, verdict: 'ok', status: rfcStatus(current) };
    const past = earlier.some(isResolvedRfc) ? 'resolved' : earlier.length ? 'draft' : 'none';
    return { ...row, verdict: 'other-gap', status: rfcStatus(current), history: past };
  });
}

function tally(rows, key) {
  const counts = {};
  for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
  return counts;
}

function main(argv) {
  const repoIndex = argv.indexOf('--repo');
  const repoRoot = path.resolve(repoIndex === -1 ? '.' : argv[repoIndex + 1]);
  const gapsPath = path.join(repoRoot, 'trm-research-gaps.md');
  const json = argv.includes('--json');
  if (argv.includes('--audit')) {
    const rows = auditResolvedGaps(fs.readFileSync(gapsPath, 'utf8'), { repoRoot });
    console.log(JSON.stringify(json ? rows : tally(rows, (r) => [r.verdict, r.status, r.history].filter(Boolean).join(' / ')), null, 2));
    return;
  }
  const apply = argv.includes('--apply');
  const restore = argv.includes('--restore-resolved');
  const [plan, applyMoves] = restore
    ? [planResolvedRestore, applyResolvedRestore]
    : [planRfcMigration, applyRfcMigration];
  const { moves, skipped = [], backupPath } = apply
    ? applyMoves(gapsPath, { repoRoot })
    : plan(fs.readFileSync(gapsPath, 'utf8'), { repoRoot });
  if (json) {
    const rows = [...moves, ...skipped.map((row) => ({ ...row, source: 'skipped' }))];
    console.log(JSON.stringify(rows.map(({ gap, from, to, source, status }) => ({ id: gap.localId, title: gap.title, description: gap.description, from, to, source, status })), null, 2));
    return;
  }
  console.log(`${apply ? 'Moved' : 'Dry run: would move'} ${moves.length} ${restore ? 'resolved' : 'open'} gaps to their own RFC file.`);
  if (skipped.length) console.log(`Skipped ${skipped.length}: the new filename belongs to an unresolved gap or RFC.`);
  console.log(JSON.stringify(tally(moves, (m) => `${m.source} / ${m.status}`), null, 2));
  if (backupPath) console.log(`Registry backup: ${backupPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
