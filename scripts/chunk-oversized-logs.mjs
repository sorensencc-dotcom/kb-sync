#!/usr/bin/env node
// ==============================================================================
// Standalone Oversized Synthesis Log Chunker
// Reuses core/nlm-chunker.mjs to split .md/.txt synthesis logs exceeding byte
// (default 340 KiB) or word (default 120,000) ceilings into sequential _partN
// files. Safe dry-run by default; pass --apply to write shard files.
//
// Usage:
//   node C:\dev\kb-sync\scripts\chunk-oversized-logs.mjs --dir <path> [--apply] [--max-bytes N] [--max-words N] [--out-dir <path>] [--archive-originals]
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  MAX_PACK_BYTES,
  MAX_PACK_WORDS,
  countWords,
  segmentOversizedItem,
} from '../core/nlm-chunker.mjs';

const DEFAULT_INTAKE_DIR = 'C:/Users/soren/trm-vault/intake/notebooklm';
const SKIP_DIRS = new Set(['.git', 'node_modules', '.nlm_pack', '_oversized_originals']);
const SHARD_FILE_RE = /_part\d+\.(md|txt)$/i;

export function findOversizedLogs(rootDir, { maxBytes = MAX_PACK_BYTES, maxWords = MAX_PACK_WORDS } = {}) {
  const hits = [];

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(fullPath);
        continue;
      }
      if (!entry.isFile() || !/\.(md|txt)$/i.test(entry.name) || SHARD_FILE_RE.test(entry.name)) continue;

      const stat = fs.statSync(fullPath);
      const content = stat.size > maxBytes ? null : fs.readFileSync(fullPath, 'utf8');
      const words = content !== null ? countWords(content) : null;
      if (stat.size > maxBytes || (words !== null && words > maxWords)) {
        hits.push({
          filePath: fullPath,
          relPath: path.relative(rootDir, fullPath).replace(/\\/g, '/'),
          bytes: stat.size,
          words,
          reason: stat.size > maxBytes ? 'BYTES' : 'WORDS',
        });
      }
    }
  }

  walk(rootDir);
  return hits;
}

export function chunkOversizedLog(filePath, {
  rootDir = path.dirname(filePath),
  outDir = null,
  maxBytes = MAX_PACK_BYTES,
  apply = false,
  archiveOriginals = false,
} = {}) {
  const content = fs.readFileSync(filePath, 'utf8');
  const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
  const segments = segmentOversizedItem({ relPath, content, frontmatter: {} }, maxBytes);
  const ext = path.extname(filePath);
  const baseName = path.basename(filePath, ext);
  const targetDir = outDir ? path.join(outDir, path.dirname(relPath)) : path.dirname(filePath);

  const written = [];
  if (apply) {
    fs.mkdirSync(targetDir, { recursive: true });
    for (let i = 0; i < segments.length; i++) {
      const partPath = path.join(targetDir, `${baseName}_part${i + 1}${ext}`);
      fs.writeFileSync(partPath, segments[i].item.content, 'utf8');
      written.push(partPath);
    }
    if (archiveOriginals) {
      const archiveDir = path.join(rootDir, '_oversized_originals', path.dirname(relPath));
      fs.mkdirSync(archiveDir, { recursive: true });
      fs.renameSync(filePath, path.join(archiveDir, path.basename(filePath)));
    }
  }

  return {
    filePath,
    relPath,
    originalBytes: Buffer.byteLength(content, 'utf8'),
    originalWords: countWords(content),
    segmentCount: segments.length,
    written,
  };
}

function parseArgs(argv) {
  const getVal = (flag) => {
    const idx = argv.indexOf(flag);
    if (idx !== -1 && idx + 1 < argv.length) return argv[idx + 1];
    const eq = argv.find((a) => a.startsWith(`${flag}=`));
    return eq ? eq.slice(flag.length + 1) : null;
  };
  return {
    dir: getVal('--dir') || DEFAULT_INTAKE_DIR,
    outDir: getVal('--out-dir'),
    maxBytes: getVal('--max-bytes') ? Number(getVal('--max-bytes')) : MAX_PACK_BYTES,
    maxWords: getVal('--max-words') ? Number(getVal('--max-words')) : MAX_PACK_WORDS,
    apply: argv.includes('--apply'),
    archiveOriginals: argv.includes('--archive-originals'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.dir)) {
    console.error(`[chunk-oversized-logs] Directory not found: ${opts.dir}`);
    process.exit(1);
  }
  const hits = findOversizedLogs(opts.dir, { maxBytes: opts.maxBytes, maxWords: opts.maxWords });
  console.log(`[chunk-oversized-logs] Found ${hits.length} oversized log(s) in ${opts.dir} (maxBytes=${opts.maxBytes}, maxWords=${opts.maxWords}, mode=${opts.apply ? 'APPLY' : 'DRY_RUN'})`);
  for (const hit of hits) {
    const res = chunkOversizedLog(hit.filePath, {
      rootDir: opts.dir,
      outDir: opts.outDir,
      maxBytes: opts.maxBytes,
      apply: opts.apply,
      archiveOriginals: opts.archiveOriginals,
    });
    console.log(`  - ${res.relPath}: ${(res.originalBytes / 1024).toFixed(1)} KiB, ${res.originalWords} words -> ${res.segmentCount} shard(s)${opts.apply ? ' [WRITTEN]' : ' [DRY-RUN]'}`);
  }
}
