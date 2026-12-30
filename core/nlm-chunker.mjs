// ==============================================================================
// Dynamic NLM Pack Chunker & ENOBUFS Buffer Overflow Guard
// Guarantees zero pack files exceed KIS-P 380 KiB chunk ceilings.
// Automatically partitions oversized categories into sequential shards.
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_PACK_BYTES = 340 * 1024; // 340 KiB chunk ceiling (10 KiB headroom below 350 KiB audit gate)
export const MAX_FACT_REGISTRY_BYTES = 38 * 1024; // 38 KiB ceiling for fact registry
export const MAX_PACK_WORDS = 120_000; // Soft target ceiling (80k-120k words sweet spot for NLM retrieval)
export const HARD_NLM_WORD_LIMIT = 500_000; // NotebookLM hard per-source word limit

export function countWords(text) {
  if (!text) return 0;
  const trimmed = String(text).trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function computeSha256(content) {
  return crypto.createHash('sha256').update(content || '', 'utf8').digest('hex');
}

export function formatFactEntry(fact) {
  const status = fact.verification_status || 'verified';
  const shortHash = (fact.fact_id || '').replace(/^sha256:/, '').slice(0, 7);
  const anchor = fact.temporal_anchor ? ` | ${fact.temporal_anchor}` : '';
  const hashTag = shortHash ? ` [hash: ${shortHash}]` : '';
  return `- [${status}] ${fact.subject} | ${fact.predicate} | ${fact.object}${anchor}${hashTag}`;
}

export function formatFactRegistrySection(facts = [], maxBytes = MAX_FACT_REGISTRY_BYTES) {
  if (!Array.isArray(facts) || facts.length === 0) return '';
  const headerLines = [
    '=== FACT REGISTRY (EVIDENCE MODE) ==='
  ];
  const footerLine = '================================================================================\n\n';

  const entries = [];
  let currentBytes = Buffer.byteLength(headerLines.join('\n') + '\n' + footerLine, 'utf8');

  for (const fact of facts) {
    const line = formatFactEntry(fact);
    const lineBytes = Buffer.byteLength(line + '\n', 'utf8');
    if (currentBytes + lineBytes <= maxBytes) {
      entries.push(line);
      currentBytes += lineBytes;
    } else {
      break;
    }
  }

  if (entries.length === 0) return '';
  return headerLines.join('\n') + '\n' + entries.join('\n') + '\n' + footerLine;
}

export function formatFileSection(item) {
  let section = `--- START FILE: ${item.relPath} ---\n`;
  if (item.frontmatter && item.frontmatter.source_title) {
    section += `PROVENANCE SOURCE: ${item.frontmatter.source_title}\n`;
    section += `REPOSITORY: ${item.frontmatter.repository || 'N/A'}\n`;
    section += `DOCUMENT DATE: ${item.frontmatter.document_date || 'N/A'}\n`;
    section += `VERIFICATION STATUS: ${item.frontmatter.verification_status || 'N/A'}\n`;
  }
  section += `\n${item.content}\n`;
  section += `--- END FILE: ${item.relPath} ---\n\n`;
  return section;
}

/**
 * Splits one item whose section alone exceeds `budget` bytes into line-bounded
 * segments, each labelled "(segment k of n)". Joining the segment contents with
 * "\n" reproduces the original content unless a single line had to be cut.
 */
export function segmentOversizedItem(item, budget) {
  const wrapperBytes = Buffer.byteLength(formatFileSection({ ...item, content: '' }), 'utf8') + 64;
  const contentBudget = Math.max(1024, budget - wrapperBytes);
  const maxCharsPerPiece = Math.floor(contentBudget / 4); // UTF-8 is at most 4 bytes per char

  const pieces = [];
  for (const line of String(item.content).split('\n')) {
    if (Buffer.byteLength(line, 'utf8') <= contentBudget) {
      pieces.push(line);
    } else {
      for (let i = 0; i < line.length; i += maxCharsPerPiece) pieces.push(line.slice(i, i + maxCharsPerPiece));
    }
  }

  const segments = [];
  let current = [];
  let currentBytes = 0;
  for (const piece of pieces) {
    const pieceBytes = Buffer.byteLength(piece, 'utf8') + 1;
    if (current.length > 0 && currentBytes + pieceBytes > contentBudget) {
      segments.push(current.join('\n'));
      current = [];
      currentBytes = 0;
    }
    current.push(piece);
    currentBytes += pieceBytes;
  }
  if (current.length > 0) segments.push(current.join('\n'));

  return segments.map((content, idx) => {
    const segmentItem = { ...item, relPath: `${item.relPath} (segment ${idx + 1} of ${segments.length})`, content };
    const formatted = formatFileSection(segmentItem);
    return { item: segmentItem, formatted, bytes: Buffer.byteLength(formatted, 'utf8') };
  });
}

/**
 * Builds the chunk header text.
 */
export function buildChunkHeader(packDef, shardIndex, totalShards, itemCount, factCount) {
  const shardSuffix = totalShards > 1 ? ` (Part ${shardIndex} of ${totalShards})` : '';
  let header = `================================================================================\n`;
  header += `THEMATIC KNOWLEDGE PACK: ${packDef.title}${shardSuffix}\n`;
  header += `CATEGORY: ${packDef.category}\n`;
  header += `TARGET NOTEBOOK: ${packDef.notebookId}\n`;
  header += `SHARD: ${shardIndex}/${totalShards}\n`;
  header += `COMPILED AT: ${new Date().toISOString()}\n`;
  header += `FACT_REGISTRY_COUNT: ${factCount}\n`;
  header += `FILE COUNT: ${itemCount}\n`;
  header += `================================================================================\n\n`;
  return header;
}

/**
 * Partition items and facts for a pack definition into bounded chunks <= MAX_PACK_BYTES.
 * @param {Object} packDef
 * @param {Array<Object>} items
 * @param {Array<Object>} facts
 * @param {Object} options
 * @returns {Array<{ filename: string, payload: string, bytes: number, items: Array, facts: Array }>}
 */
export function partitionPackIntoChunks(packDef, items = [], facts = [], options = {}) {
  const maxPackBytes = options.maxPackBytes || MAX_PACK_BYTES;
  const maxFactBytes = options.maxFactBytes || MAX_FACT_REGISTRY_BYTES;
  const maxPackWords = options.maxPackWords || MAX_PACK_WORDS;

  if (items.length === 0) {
    const header = buildChunkHeader(packDef, 1, 1, 0, facts.length);
    const factSection = formatFactRegistrySection(facts, maxFactBytes);
    const payload = header + factSection;
    return [{
      filename: packDef.filename,
      payload,
      bytes: Buffer.byteLength(payload, 'utf8'),
      wordCount: countWords(payload),
      itemCount: 0,
      factCount: facts.length
    }];
  }

  // Pre-calculate formatted file strings
  const formattedItems = items.map(item => {
    const formatted = formatFileSection(item);
    return {
      item,
      formatted,
      bytes: Buffer.byteLength(formatted, 'utf8'),
      words: countWords(formatted)
    };
  });

  // Estimate single-chunk size
  const sampleHeader = buildChunkHeader(packDef, 1, 1, items.length, facts.length);
  const factSection = formatFactRegistrySection(facts, maxFactBytes);
  const baseOverhead = Buffer.byteLength(sampleHeader, 'utf8') + Buffer.byteLength(factSection, 'utf8');
  const baseWords = countWords(sampleHeader) + countWords(factSection);
  const totalItemBytes = formattedItems.reduce((acc, curr) => acc + curr.bytes, 0);
  const totalItemWords = formattedItems.reduce((acc, curr) => acc + curr.words, 0);

  if (baseOverhead + totalItemBytes <= maxPackBytes && baseWords + totalItemWords <= maxPackWords) {
    const payload = sampleHeader + factSection + formattedItems.map(f => f.formatted).join('');
    return [{
      filename: packDef.filename,
      payload,
      bytes: Buffer.byteLength(payload, 'utf8'),
      wordCount: countWords(payload),
      itemCount: items.length,
      factCount: facts.length
    }];
  }

  // Multi-part partitioning required
  const shardOverhead = baseOverhead + 128; // safety margin for shard label
  const segmentedItems = formattedItems.flatMap((f) => (
    f.bytes + shardOverhead > maxPackBytes ? segmentOversizedItem(f.item, maxPackBytes - shardOverhead) : [f]
  ));

  const shards = [];
  let currentShardItems = [];
  let currentBytes = 0;
  let currentWords = 0;

  function flushShard(shardNumber) {
    const header = buildChunkHeader(packDef, shardNumber, 0, currentShardItems.length, facts.length);
    const payload = header + factSection + currentShardItems.map(f => f.formatted).join('');
    shards.push({
      items: currentShardItems.map(f => f.item),
      payload,
      bytes: Buffer.byteLength(payload, 'utf8')
    });
    currentShardItems = [];
    currentBytes = 0;
    currentWords = 0;
  }

  for (const formattedItem of segmentedItems) {
    const itemWords = formattedItem.words ?? countWords(formattedItem.formatted);
    // If a single item exceeds maxPackBytes or maxPackWords on its own, it must be included as its own shard
    if ((formattedItem.bytes + shardOverhead > maxPackBytes || baseWords + itemWords > maxPackWords) && currentShardItems.length === 0) {
      currentShardItems.push(formattedItem);
      flushShard(shards.length + 1);
      continue;
    }

    if (currentBytes + formattedItem.bytes + shardOverhead > maxPackBytes || baseWords + currentWords + itemWords > maxPackWords) {
      flushShard(shards.length + 1);
    }

    currentShardItems.push(formattedItem);
    currentBytes += formattedItem.bytes;
    currentWords += itemWords;
  }

  if (currentShardItems.length > 0) {
    flushShard(shards.length + 1);
  }

  const totalShards = shards.length;
  const baseName = packDef.filename.replace(/\.txt$/i, '');

  return shards.map((shard, idx) => {
    const shardIndex = idx + 1;
    const filename = totalShards === 1 ? packDef.filename : `${baseName}_part${shardIndex}.txt`;
    const finalHeader = buildChunkHeader(packDef, shardIndex, totalShards, shard.items.length, facts.length);
    const finalPayload = finalHeader + factSection + shard.items.map(item => formatFileSection(item)).join('');
    const bytes = Buffer.byteLength(finalPayload, 'utf8');

    return {
      filename,
      payload: finalPayload,
      bytes,
      wordCount: countWords(finalPayload),
      itemCount: shard.items.length,
      factCount: facts.length,
      shardIndex,
      totalShards
    };
  });
}
