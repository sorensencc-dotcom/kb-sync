#!/usr/bin/env node
/**
 * Regenerates wiki/hot.md: a bounded (~6 KiB), sanitized, read-only "read first"
 * cache for agents before querying wiki/Index.md or full files.
 *
 * Inputs (all optional / fail-soft when absent):
 *   - <repoRoot>/.sync-status.json          (latest sync run summary)
 *   - <repoRoot>/trm-research-gaps.md       (open/in-progress research gaps)
 *   - SQLite kb_documents cache (or fs walk of wikiDir if DB is absent)
 *
 * Writes atomically via core/atomic-write.mjs and validates YAML frontmatter
 * via modules/wiki/frontmatter.mjs before replacing wiki/hot.md.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFileAtomic } from '../core/atomic-write.mjs';
import { getDatabase } from '../modules/cache/db-schema.mjs';
import { scanAndSanitizeText } from '../modules/compactor/secret-pii-sanitizer.mjs';
import { redactCredentialsInText } from '../modules/wiki/credential-redaction.mjs';
import { parseWikiFrontmatter } from '../modules/wiki/frontmatter.mjs';

export const DEFAULT_MAX_BYTES = 6144;
export const DEFAULT_RECENT_LIMIT = 5;
export const DEFAULT_CONVERSATIONS_CAP = 3;
export const DEFAULT_RESEARCH_CAP = 2;
export const DEFAULT_GAPS_LIMIT = 5;
export const DEFAULT_TTL_HOURS = 24;

const RESERVED = new Set(['Index.md', 'Home.md', 'Log.md', '_Sidebar.md', 'hot.md']);
const SUB_INDEX = /^index-[a-z0-9-]+\.md$/;
const ITEM_SUMMARY_MAX = 140;

function sha256(text) {
  return crypto.createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

function sanitizeLine(raw, maxLen = ITEM_SUMMARY_MAX) {
  const { sanitizedText } = scanAndSanitizeText(redactCredentialsInText(String(raw ?? '')));
  const collapsed = sanitizedText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

function readSyncStatus(syncStatusPath) {
  try {
    const raw = fs.readFileSync(syncStatusPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const results = Array.isArray(parsed.results) ? parsed.results : [];
    const failed = results
      .filter((r) => r && r.status && r.status !== 'SUCCESS')
      .map((r) => `${r.key || r.uuid || 'unknown'}: ${sanitizeLine(r.error || r.status, 80)}`);
    const active = results
      .filter((r) => r && r.status === 'SUCCESS')
      .map((r) => r.key || r.uuid)
      .filter(Boolean);
    return {
      hash: sha256(raw),
      target: parsed.target || 'kb-sync',
      mode: parsed.mode || 'unknown',
      timestamp: parsed.timestamp || null,
      total: Number.isFinite(parsed.total) ? parsed.total : results.length,
      succeeded: Number.isFinite(parsed.succeeded) ? parsed.succeeded : active.length,
      failedCount: Number.isFinite(parsed.failed) ? parsed.failed : failed.length,
      failed,
    };
  } catch {
    return null;
  }
}

function readOpenGaps(gapsPath, limit) {
  let raw;
  try {
    raw = fs.readFileSync(gapsPath, 'utf8');
  } catch {
    return { hash: '', counts: { open: 0, inProgress: 0, triaged: 0, resolved: 0 }, items: [] };
  }
  const counts = { open: 0, inProgress: 0, triaged: 0, resolved: 0 };
  const items = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+\[(.)\]\s+(.+)$/);
    if (!m) continue;
    const mark = m[1];
    if (mark === ' ') counts.open++;
    else if (mark === '/') counts.inProgress++;
    else if (mark === '~') counts.triaged++;
    else if (mark === 'x' || mark === 'X') counts.resolved++;

    if ((mark === ' ' || mark === '/') && items.length < limit) {
      const cleaned = sanitizeLine(m[2].replace(/\(Drafted:\s*\[RFC\]\([^)]+\)\)/g, '').trim(), 160);
      if (cleaned) items.push(`[${mark}] ${cleaned}`);
    }
  }
  return { hash: sha256(raw), counts, items };
}

function summarizeContent(abstract, content) {
  let text = (abstract || '').trim();
  if (!text && content) {
    const lines = content.split(/\r?\n/);
    let i = 0;
    if (lines[0]?.trim() === '---') {
      const end = lines.findIndex((l, n) => n > 0 && l.trim() === '---');
      if (end > 0) i = end + 1;
    }
    text = lines.slice(i).map((l) => l.trim()).find((l) => l && !l.startsWith('#') && !l.startsWith('|') && !/^[-*_]{3,}$/.test(l)) || '';
  }
  return sanitizeLine(text, ITEM_SUMMARY_MAX);
}

function walkWikiFallback(wikiDir, prefix) {
  const out = [];
  function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.md')) {
        const rel = path.relative(wikiDir, full).split(path.sep).join('/');
        if (RESERVED.has(rel) || SUB_INDEX.test(rel)) continue;
        let stat;
        let content = '';
        try {
          stat = fs.statSync(full);
          content = fs.readFileSync(full, 'utf8');
        } catch { continue; }
        out.push({
          file_path: `${prefix}${rel}`,
          rel,
          abstract: null,
          content,
          sha256: sha256(content),
          mtime_ms: stat.mtimeMs,
        });
      }
    }
  }
  walk(wikiDir);
  return out;
}

function readDiskConversationPages(wikiDir, prefix, limit) {
  const convRoot = path.join(wikiDir, 'conversations');
  let entries;
  try { entries = fs.readdirSync(convRoot, { withFileTypes: true }); } catch { return []; }

  const out = [];
  const subdirs = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort((a, b) => b.localeCompare(a));

  const readMd = (full) => {
    const rel = path.relative(wikiDir, full).split(path.sep).join('/');
    try {
      const stat = fs.statSync(full);
      const content = fs.readFileSync(full, 'utf8');
      return {
        file_path: `${prefix}${rel}`,
        rel,
        abstract: null,
        content,
        sha256: sha256(content),
        mtime_ms: stat.mtimeMs,
      };
    } catch {
      return null;
    }
  };

  for (const e of entries) {
    if (e.isFile() && e.name.endsWith('.md')) {
      const item = readMd(path.join(convRoot, e.name));
      if (item) out.push(item);
    }
  }

  // Scan newest dated folders first; stop once we have ample candidates past limit.
  const scanBudget = Math.max(limit * 4, 20);
  for (const dirName of subdirs) {
    const dirPath = path.join(convRoot, dirName);
    let files;
    try { files = fs.readdirSync(dirPath, { withFileTypes: true }); } catch { continue; }
    for (const f of files) {
      if (!f.isFile() || !f.name.endsWith('.md')) continue;
      const item = readMd(path.join(dirPath, f.name));
      if (item) out.push(item);
    }
    if (out.length >= scanBudget) break;
  }

  return out;
}

function selectPrioritizedRecent(rows, { recentLimit, conversationsCap, researchCap }) {
  const byRecency = (a, b) => (b.mtime_ms || 0) - (a.mtime_ms || 0) || a.file_path.localeCompare(b.file_path);
  const bucketOf = (rel) => {
    const idx = rel.indexOf('/');
    return idx >= 0 ? rel.slice(0, idx) : '';
  };

  const conversations = rows.filter((r) => bucketOf(r.rel) === 'conversations').sort(byRecency);
  const research = rows.filter((r) => bucketOf(r.rel) === 'research').sort(byRecency);
  const otherNarrative = rows
    .filter((r) => {
      const b = bucketOf(r.rel);
      return b !== 'conversations' && b !== 'research' && b !== 'entities';
    })
    .sort(byRecency);
  const entities = rows.filter((r) => bucketOf(r.rel) === 'entities').sort(byRecency);

  const picked = [];
  const seen = new Set();
  const take = (list, cap) => {
    let added = 0;
    for (const item of list) {
      if (picked.length >= recentLimit || added >= cap) break;
      if (seen.has(item.file_path)) continue;
      seen.add(item.file_path);
      picked.push(item);
      added++;
    }
  };

  // Primary quota: up to conversationsCap from conversations/, researchCap from research/.
  take(conversations, conversationsCap);
  take(research, researchCap);
  // Secondary backfill before entities: remaining narrative pages (concepts/lessons/etc. + extra conv/research).
  take([...otherNarrative, ...conversations, ...research].sort(byRecency), recentLimit);
  // Final fallback: entities/ only when fewer than recentLimit narrative pages exist.
  take(entities, recentLimit);

  return picked;
}

function readWikiPages({ dbPath, wikiDir, prefix, recentLimit, conversationsCap, researchCap }) {
  let rows = null;
  if (dbPath && fs.existsSync(dbPath)) {
    const db = getDatabase(dbPath, { readonly: true });
    try {
      rows = db
        .prepare('SELECT file_path, abstract, content, sha256, mtime_ms FROM kb_documents WHERE file_path LIKE ? ORDER BY COALESCE(mtime_ms, 0) DESC, file_path ASC')
        .all(`${prefix}%`)
        .map((r) => ({ ...r, rel: r.file_path.slice(prefix.length) }))
        .filter((r) => r.rel.endsWith('.md') && !RESERVED.has(r.rel) && !SUB_INDEX.test(r.rel));
    } finally {
      db.close();
    }
  }

  if (!rows) {
    rows = walkWikiFallback(wikiDir, prefix);
  } else {
    // wiki/conversations/ is often outside kb_documents; merge recent disk notes so they surface.
    const byPath = new Map(rows.map((r) => [r.file_path, r]));
    for (const conv of readDiskConversationPages(wikiDir, prefix, conversationsCap)) {
      const existing = byPath.get(conv.file_path);
      if (!existing || (conv.mtime_ms || 0) > (existing.mtime_ms || 0)) {
        byPath.set(conv.file_path, conv);
      }
    }
    rows = [...byPath.values()];
  }

  const hashInput = [...rows]
    .sort((a, b) => a.file_path.localeCompare(b.file_path))
    .map((r) => `${r.file_path}:${r.sha256 || ''}`)
    .join('\n');

  const recent = selectPrioritizedRecent(rows, { recentLimit, conversationsCap, researchCap }).map((r) => ({
    path: r.file_path,
    summary: summarizeContent(r.abstract, r.content),
    updated: Number.isFinite(r.mtime_ms) && r.mtime_ms > 0 ? new Date(r.mtime_ms).toISOString().slice(0, 10) : null,
  }));

  return {
    pageCount: rows.length,
    pagesHash: sha256(hashInput),
    recent,
  };
}

function renderDocument({ generatedAt, ttlHours, pageCount, sourceHash, syncLines, gapHeader, gapItems, recentItems, pointerLines }) {
  const frontmatter = [
    '---',
    'title: "Wiki Hot Cache"',
    'category: wiki',
    'status: active',
    'type: hot-cache',
    `generated_at: ${generatedAt}`,
    'generated_by: scripts/generate-hot-cache.mjs',
    `page_count: ${pageCount}`,
    `source_hash: ${sourceHash}`,
    `ttl_hours: ${ttlHours}`,
    '---',
  ].join('\n');

  const body = [
    '',
    '# Wiki Hot Cache (Read First)',
    '',
    'Derived snapshot generated by `scripts/generate-hot-cache.mjs`. Do not edit by hand.',
    '',
    '## 1. Sync & Pipeline Status',
    ...(syncLines.length ? syncLines : ['- No `.sync-status.json` recorded yet.']),
    '',
    '## 2. Active Research Gaps & Contradictions',
    gapHeader,
    ...(gapItems.length ? gapItems.map((g) => `- ${g}`) : ['- None active (`[ ]` / `[/]`).']),
    '',
    '## 3. Recently Touched Wiki Pages',
    ...(recentItems.length
      ? recentItems.map((r, i) => `${i + 1}. \`${r.path}\`${r.updated ? ` (${r.updated})` : ''}${r.summary ? ` — ${r.summary}` : ''}`)
      : ['- No indexed wiki pages yet.']),
    '',
    '## 4. Where to Go Next (L1/L2 Pointers)',
    ...pointerLines,
    '',
  ].join('\n');

  const { sanitizedText } = scanAndSanitizeText(redactCredentialsInText(body));
  return `${frontmatter}${sanitizedText}`;
}

function fitWithinByteBudget(parts, maxBytes) {
  const syncLines = [...parts.syncLines];
  const gapItems = [...parts.gapItems];
  const recentItems = [...parts.recentItems];
  const pointerLines = [...parts.pointerLines];

  const render = () => renderDocument({ ...parts, syncLines, gapItems, recentItems, pointerLines });
  let output = render();
  let trimmed = false;

  while (Buffer.byteLength(output, 'utf8') > maxBytes) {
    trimmed = true;
    if (recentItems.length > 1) recentItems.pop();
    else if (gapItems.length > 1) gapItems.pop();
    else if (syncLines.length > 1) syncLines.pop();
    else if (pointerLines.length > 1) pointerLines.pop();
    else if (recentItems.length > 0) recentItems.pop();
    else if (gapItems.length > 0) gapItems.pop();
    else break;
    output = render();
  }

  // Final safety clamp if even minimal content exceeds a very small maxBytes.
  if (Buffer.byteLength(output, 'utf8') > maxBytes) {
    const suffix = '\n…(truncated)\n';
    const budget = Math.max(0, maxBytes - Buffer.byteLength(suffix, 'utf8'));
    const buf = Buffer.from(output, 'utf8').subarray(0, budget);
    let safe = buf.toString('utf8');
    // Drop trailing replacement char if we sliced mid-codepoint.
    if (safe.endsWith('\uFFFD')) safe = safe.slice(0, -1);
    output = `${safe}${suffix}`;
  }

  return { output, trimmed, counts: { recent: recentItems.length, gaps: gapItems.length, sync: syncLines.length } };
}

export function generateHotCache({
  repoRoot = process.cwd(),
  dbPath,
  wikiDir,
  syncStatusPath,
  gapsPath,
  prefix = 'wiki/',
  maxBytes = DEFAULT_MAX_BYTES,
  recentLimit = DEFAULT_RECENT_LIMIT,
  conversationsCap = DEFAULT_CONVERSATIONS_CAP,
  researchCap = DEFAULT_RESEARCH_CAP,
  gapsLimit = DEFAULT_GAPS_LIMIT,
  ttlHours = DEFAULT_TTL_HOURS,
  now = new Date(),
} = {}) {
  const root = path.resolve(repoRoot);
  const resolvedWikiDir = path.resolve(wikiDir || path.join(root, 'wiki'));
  const resolvedDbPath = dbPath !== undefined ? (dbPath ? path.resolve(dbPath) : null) : path.join(root, '.kb_cache', 'knowledge.db');
  const resolvedSyncPath = path.resolve(syncStatusPath || path.join(root, '.sync-status.json'));
  const resolvedGapsPath = path.resolve(gapsPath || path.join(root, 'trm-research-gaps.md'));
  const generatedAt = (now instanceof Date ? now : new Date(now)).toISOString();

  const syncStatus = readSyncStatus(resolvedSyncPath);
  const gaps = readOpenGaps(resolvedGapsPath, gapsLimit);
  const wiki = readWikiPages({ dbPath: resolvedDbPath, wikiDir: resolvedWikiDir, prefix, recentLimit, conversationsCap, researchCap });

  const sourceHash = sha256(`${syncStatus?.hash || ''}\0${gaps.hash}\0${wiki.pagesHash}`);

  const syncLines = [];
  if (syncStatus) {
    syncLines.push(
      `- Last sync (\`${syncStatus.target}\` / \`${syncStatus.mode}\`): ${syncStatus.succeeded}/${syncStatus.total} succeeded, ${syncStatus.failedCount} failed${syncStatus.timestamp ? ` at \`${syncStatus.timestamp}\`` : ''}.`
    );
    for (const failure of syncStatus.failed.slice(0, 5)) {
      syncLines.push(`- Failure: ${failure}`);
    }
  }

  const gapHeader = `- Counts: open=${gaps.counts.open}, in_progress=${gaps.counts.inProgress}, triaged=${gaps.counts.triaged}, resolved=${gaps.counts.resolved}`;
  const pointerLines = [
    '- Full wiki catalog: `wiki/Index.md`',
    '- Research gaps registry: `trm-research-gaps.md`',
    '- Sync status & pack consolidator: `.sync-status.json`, `scripts/consolidate-pack.mjs`',
    '- Local hybrid search / cache: `.kb_cache/knowledge.db` (`query_context_cache`)',
  ];

  const { output, trimmed, counts } = fitWithinByteBudget(
    {
      generatedAt,
      ttlHours,
      pageCount: wiki.pageCount,
      sourceHash,
      syncLines,
      gapHeader,
      gapItems: gaps.items,
      recentItems: wiki.recent,
      pointerLines,
    },
    maxBytes
  );

  const parsed = parseWikiFrontmatter(output);
  if (!parsed.hasFrontmatter || !parsed.frontmatter.title || !parsed.frontmatter.source_hash) {
    throw new Error('Generated wiki/hot.md failed YAML frontmatter verification');
  }

  const outPath = path.join(resolvedWikiDir, 'hot.md');
  writeFileAtomic(outPath, output);

  const bytes = Buffer.byteLength(output, 'utf8');
  return {
    path: outPath,
    bytes,
    maxBytes,
    trimmed,
    pageCount: wiki.pageCount,
    sourceHash,
    counts,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
  const repoRoot = arg('repo-root') ? path.resolve(arg('repo-root')) : process.cwd();
  const maxBytesArg = arg('max-bytes');
  const result = generateHotCache({
    repoRoot,
    dbPath: arg('db') ? path.resolve(arg('db')) : path.join(repoRoot, '.kb_cache', 'knowledge.db'),
    wikiDir: arg('wiki') ? path.resolve(arg('wiki')) : path.join(repoRoot, 'wiki'),
    maxBytes: maxBytesArg ? Number(maxBytesArg) : DEFAULT_MAX_BYTES,
  });
  console.log(
    `[wiki-hot] wrote ${path.relative(repoRoot, result.path)} (${result.bytes}/${result.maxBytes} bytes, pages=${result.pageCount}, hash=${result.sourceHash.slice(0, 12)}${result.trimmed ? ', trimmed' : ''})`
  );
}
