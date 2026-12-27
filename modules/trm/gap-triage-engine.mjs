import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getDatabase, DEFAULT_DB_PATH } from '../cache/db-schema.mjs';
import { handleQueryContextCache, handleFetchTopicNote } from '../../scripts/mcp-memory-server.mjs';
import {
  generateEmbedding,
  searchDenseVectors,
  reciprocalRankFusion,
} from '../cache/vector-store.mjs';
import {
  extractCodeSymbols,
  fetchAstBlastRadius,
  formatAstGroundingSection,
  isCodeDomainGap,
} from './ast-grounding.mjs';
import { searchWebFallback } from './web-search-fallback.mjs';
import { filterMatchedDocuments } from './jev-filter.mjs';
import { acquireLock } from './storage/transaction-manager.mjs';
import { writeFileAtomic } from '../../core/atomic-write.mjs';

export function parseNumericRange(valString) {
  if (!valString) return { min: 0, max: 0, unit: '' };
  const cleaned = String(valString).replace(/,/g, '').trim();
  const rangeMatch = cleaned.match(/^~?(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*(.*)$/);
  if (rangeMatch) {
    return {
      min: Number.parseFloat(rangeMatch[1]),
      max: Number.parseFloat(rangeMatch[2]),
      unit: rangeMatch[3].trim(),
    };
  }
  const singleMatch = cleaned.match(/^~?(\d+(?:\.\d+)?)\s*(.*)$/);
  if (!singleMatch) return { min: 0, max: 0, unit: valString };
  const value = Number.parseFloat(singleMatch[1]);
  return { min: value, max: value, unit: singleMatch[2].trim() };
}

export function evaluateClaim(claim, settledFacts = {}) {
  const parsed = parseNumericRange(claim.raw_value);
  const entity = String(claim.entity || '').toLowerCase();
  const attribute = String(claim.attribute || '').toLowerCase();

  for (const fact of Object.values(settledFacts)) {
    if (
      String(fact.entity || '').toLowerCase() === entity &&
      String(fact.attribute || '').toLowerCase() === attribute
    ) {
      const canonical = Number(fact.canonical_value);
      const allowed = Math.abs(canonical) * (fact.tolerance_pct ?? 0);
      const outside = parsed.max < canonical - allowed || parsed.min > canonical + allowed;
      if (!outside) return { action: 'FACT_CONFIRMED', fact_id: fact.fact_id };

      const hash = crypto
        .createHash('sha256')
        .update(`${entity}:${attribute}:${claim.raw_value}`, 'utf8')
        .digest('hex')
        .slice(0, 8);
      const notebook = String(claim.notebook_id || 'nb').replace(/[^a-z0-9-]/gi, '').slice(0, 12);
      return {
        action: 'CONTRADICTION_DETECTED',
        fact_id: fact.fact_id,
        conflictDraftFilename: `rfc-gap-conflict-${notebook}-${fact.fact_id}-${hash}.md`.slice(0, 64),
      };
    }
  }

  return { action: 'UNSETTLED_CLAIM' };
}

/**
 * Derive a stable topic slug fragment from a gap title for namespaced gap IDs.
 * Strips surrounding **, prefers text before ` (`, then slugifies.
 *
 * @param {string} title
 * @returns {string}
 */
export function slugifyTopicKey(title) {
  let text = String(title || '').trim();
  text = text.replace(/^\*\*/, '').replace(/\*\*$/, '').trim();
  const parenIdx = text.indexOf(' (');
  if (parenIdx !== -1) {
    text = text.slice(0, parenIdx).trim();
  }
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
}

const RFC_LINK_SUFFIX = /\s*\((?:Drafted|Resolved):\s*(?:\[RFC\]\([^)]*\)|[^)]*)\)/g;

/** Removes the `(Drafted: ...)` and `(Resolved: ...)` suffixes from a registry line. */
export const stripRfcLink = (text) => text.replace(RFC_LINK_SUFFIX, '');

/**
 * RFC filename (without extension) for a gap. GAP numbers restart with every
 * notebook sweep and long titles are cut, so a hash of the full gap text keeps
 * two gaps from sharing a file.
 *
 * @param {{ id: string, title: string, description: string }} gap
 * @returns {string}
 */
export function rfcSlugForGap(gap) {
  const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const prefix = `rfc-${slugify(gap.id)}-${slugify(gap.title).slice(0, 30)}`.replace(/-+$/, '');
  const text = `${gap.title}\n${gap.description}`.replace(/\s+/g, ' ').trim();
  const hash = crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 8);
  return `${prefix}-${hash}`;
}

/** True when an RFC holds research results that a new draft must not replace. */
export function rfcHasFindings(content) {
  return /^(?:status:\s*"?resolved\b|resolution_check:|## Automated Resolution|## Local Verification Check)/m.test(content);
}

/** Replaces the first line equal to `from`; null when no line matches. */
function replaceLine(content, from, to) {
  const parts = content.split(/(\r?\n)/);
  const index = parts.indexOf(from);
  if (index === -1) return null;
  parts[index] = to;
  return parts.join('');
}

const asInProgress = (line) => line.replace(/^- \[[ /]\]/, '- [/]');

/**
 * Parses markdown gap items from trm-research-gaps.md.
 * Supports standard task list markdown: - [ ] [GAP-01] Title / Description
 *
 * Canonical `id` is namespaced as `${localId}--${topicKey}` when topicKey is
 * non-empty so reused local bracket IDs across topics do not collide in RFC
 * gap_id / topicSlug prefixes. On-disk markdown keeps the local bracket id.
 *
 * @param {string} content - Markdown file content
 * @returns {Array<{ id: string, localId: string, topicKey: string, title: string, description: string, status: string, line: string, raw: string }>}
 */
export function parseGapItems(content) {
  const lines = content.split(/\r?\n/);
  const gaps = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Match - [ ], - [x], - [/] or - [~] (backlog, see scripts/trm-gap-backlog.mjs) followed by optional [GAP-XXX] or text
    const match = trimmed.match(/^-\s*\[([ xX/~])\]\s*(?:\[(GAP-\d+)\])?\s*(.*)$/);
    if (match) {
      const checkState = match[1].toLowerCase();
      let status = 'pending';
      if (checkState === 'x') status = 'resolved';
      else if (checkState === '/') status = 'in-progress';
      else if (checkState === '~') status = 'backlog';

      const localId = match[2] || `GAP-${String(gaps.length + 1).padStart(2, '0')}`;
      const rawText = match[3].trim();
      const fullText = stripRfcLink(rawText).trim();
      
      const colonIdx = fullText.indexOf(':');
      let title = fullText;
      let description = fullText;
      if (colonIdx !== -1) {
        title = fullText.slice(0, colonIdx).trim();
        description = fullText.slice(colonIdx + 1).trim();
      }

      const topicKey = slugifyTopicKey(title);
      const id = topicKey ? `${localId}--${topicKey}` : localId;

      gaps.push({
        id,
        localId,
        topicKey,
        title,
        description,
        status,
        line: trimmed,
        raw: line
      });
    }
  }

  return gaps;
}

/**
 * Triages a single gap item against the SQLite context cache.
 * Uses cognitive query expansion, hybrid vector search (RRF), and AST call-graph grounding.
 *
 * @param {Object} dbInstance - SQLite Database instance
 * @param {Object} gap - Parsed gap object
 * @param {Object} [options]
 * @param {Function|null} [options.expandSearchQuery] - Query expander fn (async)
 * @param {Object|null} [options.circuitBreaker] - Circuit breaker instance
 * @param {Object} [options.expandOptions] - Options forwarded to expandSearchQuery
 * @returns {Promise<{ gap: Object, matchedDocuments: Array, citations: Array, rfcContent: string, topicSlug: string }>}
 */
export async function triageGapAgainstCache(dbInstance, gap, options = {}) {
  const { expandSearchQuery = null, circuitBreaker = null, expandOptions = {}, jevCircuitBreaker = null } = options;

  let query;
  let expansionMethod = 'raw';

  if (expandSearchQuery) {
    try {
      const result = await expandSearchQuery(gap, dbInstance, {
        ...expandOptions,
        circuitBreaker,
      });
      query = result.query;
      expansionMethod = result.method;
    } catch {
      // Defensive: if expander throws unexpectedly, fall back to raw query
      query = `${gap.title} ${gap.description}`.replace(/[[\]()#*]/g, ' ').trim();
    }
  } else {
    // Legacy path: raw lexical concatenation (used when --no-expand is set)
    query = `${gap.title} ${gap.description}`.replace(/[[\]()#*]/g, ' ').trim();
  }

  const targetLimit = options.limit || 5;
  const searchLimit = targetLimit * 3;
  const isCircularResearchArtifact = (doc) => {
    const p = String(doc?.file_path || doc?.id || '').replace(/\\/g, '/').toLowerCase();
    return p.includes('/wiki/research/rfc-') || p.startsWith('wiki/research/rfc-') || p.includes('trm-gap-brief-');
  };

  // 1. Lexical search via SQLite FTS5
  let lexicalHits = [];
  if (dbInstance) {
    try {
      const searchRes = handleQueryContextCache(dbInstance, {
        query,
        category: 'all',
        limit: searchLimit
      });

      if (!searchRes.isError && searchRes.content?.[0]?.text) {
        try {
          lexicalHits = JSON.parse(searchRes.content[0].text)
            .filter((d) => !isCircularResearchArtifact(d))
            .slice(0, targetLimit);
        } catch {}
      }
    } catch {}
  }

  // 2. Dense vector search & RRF blending (Path B)
  let matchedDocuments = lexicalHits;
  let retrievalMode = 'lexical';

  if (dbInstance) {
    try {
      const rawGapText = `${gap.title} ${gap.description}`;
      const embeddingRes = await generateEmbedding(rawGapText, {
        provider: expandOptions.provider === 'offline' ? 'offline' : 'auto',
        timeoutMs: 3000,
      });

      const vectorHits = searchDenseVectors(dbInstance, embeddingRes.vector, {
        limit: searchLimit,
      }).filter((d) => !isCircularResearchArtifact(d)).slice(0, targetLimit);

      if (vectorHits.length > 0) {
        matchedDocuments = reciprocalRankFusion(lexicalHits, vectorHits, {
          k: 60,
          limit: targetLimit,
        });
        retrievalMode = 'hybrid-rrf';
      }
    } catch {
      // Fail-soft: continue with lexical hits if vector search fails
      matchedDocuments = lexicalHits;
    }
  }

  if (retrievalMode === 'hybrid-rrf') {
    const { matchedDocuments: filtered, applied } = await filterMatchedDocuments(
      gap, matchedDocuments, { circuitBreaker: jevCircuitBreaker }
    );
    matchedDocuments = filtered;
    if (applied) retrievalMode = 'hybrid-rrf+jev';
  }

  // 2b. Live Web Fallback (Path D: Parallel / TinyFish) if local cache has 0 matches
  const allowWebFallback = options.webFallback ?? (process.env.TRM_WEB_FALLBACK === '1');
  if (matchedDocuments.length === 0 && allowWebFallback) {
    try {
      const webHits = searchWebFallback(`${gap.title} ${gap.description}`, {
        limit: options.limit || 3,
        timeoutMs: 8000,
      });
      if (webHits.length > 0) {
        matchedDocuments = webHits;
        retrievalMode = webHits[0].retrieval_mode || 'web-fallback';
      }
    } catch {
      // Fail-soft: continue if web fallback encounters errors
    }
  }

  // 3. AST Call-Graph Grounding (Path C) — only for software_dev / code-domain gaps
  let astSection = '';
  let groundedSymbols = [];
  try {
    if (isCodeDomainGap(gap, matchedDocuments, options)) {
      const combinedSearchText = `${gap.title} ${gap.description} ${matchedDocuments.map(d => d.content || '').join(' ')}`;
      const candidateSymbols = extractCodeSymbols(combinedSearchText);
      if (candidateSymbols.length > 0) {
        const astResults = fetchAstBlastRadius(candidateSymbols, { maxSymbols: 3 });
        if (astResults.length > 0) {
          astSection = formatAstGroundingSection(astResults);
          groundedSymbols = astResults.map(r => r.symbol);
        }
      }
    }
  } catch {
    // Fail-soft: continue without AST grounding if error occurs
  }

  if (!astSection) {
    astSection = formatAstGroundingSection([]);
  }

  const topicSlug = rfcSlugForGap(gap);

  const citations = matchedDocuments.map((doc) => doc.file_path || doc.id);
  const evidenceList = matchedDocuments.length > 0
    ? matchedDocuments.map((doc) => {
        const cleanSnippet = (doc.snippet || doc.content || '')
          .replace(/\r?\n/g, ' ')
          .replace(/\[MATCH\]|\[\/MATCH\]/g, '')
          .replace(/[[\]()]/g, '')
          .slice(0, 250)
          .trim();
        const modeTag = doc.retrieval_mode ? ` [${doc.retrieval_mode}]` : '';
        const jevTag = typeof doc.jev_score === 'number'
          ? ` [jev:${doc.jev_score.toFixed(2)}]`
          : '';
        return `- **${doc.topic}** (\`${doc.file_path}\`)${modeTag}${jevTag}:\n  > ${cleanSnippet}`;
      }).join('\n')
    : '- *No immediate context matches found in local knowledge cache. External investigation required.*';

  const rfcContent = `---
title: "RFC: ${gap.id} - ${gap.title}"
category: "research"
topic: "${topicSlug}"
gap_id: "${gap.id}"
status: "draft"
created_at: "${new Date().toISOString()}"
expansion_method: "${expansionMethod}"
retrieval_mode: "${retrievalMode}"
ast_grounded_symbols: ${JSON.stringify(groundedSymbols)}
citations: ${JSON.stringify(citations)}
---

# RFC: ${gap.id} - ${gap.title}

## 1. Problem Statement & Context
${gap.description || gap.title}

## 2. Evidence Grounding & Cache Findings
The following related context nodes were retrieved from the local knowledge base via ${retrievalMode} search:

${evidenceList}

${astSection}
## 4. Proposed Resolution & Protocol Decision
- Specify clear interface contracts and execution requirements addressing this gap.
- Maintain deterministic state across pipeline boundaries and fail-soft fallbacks.

## 5. Open Questions & Residual Risk
- [ ] Are additional integration tests required to verify protocol compliance?
- [ ] Does this resolution introduce cross-platform drift across runtime targets?
`;

  if (options.spurSession && Array.isArray(matchedDocuments) && matchedDocuments.length > 0) {
    for (const doc of matchedDocuments) {
      const contentId = doc.file_path || doc.id || doc.topic;
      if (contentId) {
        options.spurSession.recordRetrieved({
          contentId,
          contentUrl: doc.url,
          sourceRole: doc.retrieval_mode === 'web-fallback' ? 'web' : 'cache',
          mediaType: 'text/markdown',
          licenseRef: doc.license_ref,
          termsRef: doc.terms_ref
        });
        options.spurSession.recordGrounded({
          contentId,
          contentUrl: doc.url,
          scope: gap.topicKey || 'trm',
          cached: doc.retrieval_mode !== 'web-fallback',
          licenseRef: doc.license_ref,
          termsRef: doc.terms_ref
        });
        options.spurSession.recordCited({
          id: `cite-${topicSlug}-${contentId}`,
          outputId: topicSlug,
          contentId,
          contentUrl: doc.url,
          licenseRef: doc.license_ref,
          termsRef: doc.terms_ref
        });
      }
    }
  }

  return {
    gap,
    topicSlug,
    matchedDocuments,
    citations,
    rfcContent
  };
}

/**
 * Runs the full gap triage cycle: reads gaps file, evaluates cache matches,
 * writes synthesized RFC notes to output directory, and updates gaps file with RFC links.
 * Processes gaps concurrently (up to `options.concurrency` parallel tasks).
 *
 * @param {Object} options
 * @param {string} options.gapsFilePath - Path to trm-research-gaps.md
 * @param {string} options.outputDir - Output directory for synthesized RFCs (e.g. wiki/research/)
 * @param {string} [options.dbPath] - Path to SQLite database
 * @param {boolean} [options.dryRun=false] - Dry run mode
 * @param {boolean} [options.noExpand=false] - Disable cognitive query expansion
 * @param {string} [options.provider] - LLM provider override
 * @param {string} [options.model] - LLM model override
 * @param {number} [options.timeoutMs] - Provider timeout in ms
 * @param {number} [options.concurrency] - Max parallel gap triage tasks
 * @param {boolean} [options.force=false] - Reprocess in-progress ([/]) drafted gaps
 * @returns {Promise<{ processed: number, rfcFiles: string[], updatedGapsContent: string }>}
 */
export async function executeGapTriage(options = {}) {
  const gapsPath = path.resolve(options.gapsFilePath);
  const outputDir = path.resolve(options.outputDir);
  const dbPath = options.dbPath || DEFAULT_DB_PATH;
  const dryRun = !!options.dryRun;
  const noExpand = !!options.noExpand;
  const concurrency = Number(process.env.TRM_EXPANDER_CONCURRENCY ?? options.concurrency ?? 3);

  if (!fs.existsSync(gapsPath)) {
    throw new Error(`Gaps file not found at: ${gapsPath}`);
  }

  const db = getDatabase(dbPath, { readonly: true });
  const force = !!options.force;

  // Claim pending gaps under lock before starting async triage so a second
  // concurrent process cannot select and duplicate the same [ ] gaps.
  let rawContent;
  let pendingGaps;
  const claimLock = acquireLock(`${gapsPath}.lock`);
  try {
    rawContent = fs.readFileSync(gapsPath, 'utf8');
    const parsedGaps = parseGapItems(rawContent);
    // Default: only pending ([ ]). Skip in-progress ([/]) drafts unless --force.
    // Resolved ([x]) gaps are never reprocessed.
    pendingGaps = parsedGaps.filter((g) => {
      if (g.status === 'resolved') return false;
      if (g.status === 'in-progress') return force;
      return g.status === 'pending';
    });

    if (!dryRun && pendingGaps.length > 0) {
      let claimedContent = rawContent;
      for (const gap of pendingGaps) {
        claimedContent = replaceLine(claimedContent, gap.raw, asInProgress(gap.raw)) ?? claimedContent;
      }
      if (claimedContent !== rawContent) {
        writeFileAtomic(gapsPath, claimedContent);
      }
    }
  } finally {
    claimLock.release();
  }

  if (!fs.existsSync(outputDir) && !dryRun) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Lazy-load expander only if needed (avoids import cost when --no-expand)
  let expandSearchQuery = null;
  let circuitBreaker = null;
  let jevCircuitBreaker = null;
  if (!noExpand) {
    const expander = await import('./query-expander.mjs');
    expandSearchQuery = expander.expandSearchQuery;
    circuitBreaker = expander.createCircuitBreaker();
    jevCircuitBreaker = expander.createCircuitBreaker();
  }

  const expandOptions = {
    provider: options.provider,
    ollamaModel: options.model,
    timeoutMs: options.timeoutMs,
  };

  const rfcFiles = [];
  const lineUpdates = [];
  let updatedContent = rawContent;
  let processed = 0;

  // Process gaps in bounded concurrency batches
  for (let i = 0; i < pendingGaps.length; i += concurrency) {
    const batch = pendingGaps.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map((gap) =>
        triageGapAgainstCache(db, gap, {
          expandSearchQuery,
          circuitBreaker,
          jevCircuitBreaker,
          expandOptions,
          webFallback: options.webFallback,
          limit: 3,
        })
      )
    );

    for (const triageResult of results) {
      const rfcFilename = `${triageResult.topicSlug}.md`;
      const rfcFullPath = path.join(outputDir, rfcFilename);

      const keepExisting = fs.existsSync(rfcFullPath) && rfcHasFindings(fs.readFileSync(rfcFullPath, 'utf8'));
      if (!dryRun && !keepExisting) {
        fs.writeFileSync(rfcFullPath, triageResult.rfcContent, 'utf8');
      }
      rfcFiles.push(path.relative(process.cwd(), rfcFullPath).replace(/\\/g, '/'));
      processed++;

      // Update gap line in markdown with RFC backlink (keep local bracket id on disk)
      const { gap } = triageResult;
      const bracketId = gap.localId || gap.id;
      const rfcRelativePath = path.relative(path.dirname(gapsPath), rfcFullPath).replace(/\\/g, '/');
      const updatedLine = gap.title === gap.description
        ? `- [/] [${bracketId}] ${gap.title} (Drafted: [RFC](${rfcRelativePath}))`
        : `- [/] [${bracketId}] ${gap.title}: ${gap.description} (Drafted: [RFC](${rfcRelativePath}))`;
      updatedContent = replaceLine(updatedContent, gap.raw, updatedLine) ?? updatedContent;
      lineUpdates.push({
        from: asInProgress(gap.raw),
        fallbackFrom: gap.raw,
        to: updatedLine,
      });
    }
  }

  if (!dryRun && processed > 0) {
    const writeLock = acquireLock(`${gapsPath}.lock`);
    try {
      let latestContent = fs.readFileSync(gapsPath, 'utf8');
      for (const { from, fallbackFrom, to } of lineUpdates) {
        latestContent = replaceLine(latestContent, from, to)
          ?? replaceLine(latestContent, fallbackFrom, to)
          ?? latestContent;
      }
      writeFileAtomic(gapsPath, latestContent);
      updatedContent = latestContent;
    } finally {
      writeLock.release();
    }
  }

  db.close();

  return {
    processed,
    rfcFiles,
    updatedGapsContent: updatedContent
  };
}

/**
 * Scans vault fact cards and SQLite context cache to automatically mark
 * in-progress gaps as resolved (- [x]) when matching facts exist.
 *
 * @param {string} gapsFilePath
 * @param {Object} [options]
 * @returns {Promise<{ resolvedCount: number, resolvedGaps: string[] }>}
 */
export async function reconcileResolvedGaps(gapsFilePath, options = {}) {
  const gapsPath = path.resolve(gapsFilePath);
  if (!fs.existsSync(gapsPath)) return { resolvedCount: 0, resolvedGaps: [] };

  const rawContent = await fs.promises.readFile(gapsPath, 'utf8');
  const parsedGaps = parseGapItems(rawContent);
  const inProgressGaps = parsedGaps.filter((g) => g.status === 'in-progress');

  if (inProgressGaps.length === 0) {
    return { resolvedCount: 0, resolvedGaps: [] };
  }

  const vaultRoot = options.vaultRoot || 'C:\\Users\\soren\\trm-vault';
  let resolvedGaps = [];

  const topicsDir = path.join(vaultRoot, 'topics');
  const factTexts = [];
  if (fs.existsSync(topicsDir)) {
    try {
      const topics = await fs.promises.readdir(topicsDir);

      // Node.js fs.promises are sometimes slower than fs.readFileSync for tens of thousands of tiny files
      // due to Promise allocation overhead. However, the original code called `fs.existsSync` on EVERY directory
      // AND every file, which requires a separate blocking syscall.
      // We can batch the checking and read concurrently.

      const BATCH_SIZE = 1000;
      for (let i = 0; i < topics.length; i += BATCH_SIZE) {
        const chunk = topics.slice(i, i + BATCH_SIZE);

        // Only attempt to read files that exist to avoid throw/catch overhead for 10000 missing files
        // (Assuming facts are only in some topics, or even if in all, checking existance first or directly reading).
        // Since we know the path, we can directly readFile and catch the error.

        const chunkPromises = chunk.map(async (topic) => {
          const factsPath = path.join(topicsDir, topic, 'extracted-facts.json');
          try {
            const content = await fs.promises.readFile(factsPath, 'utf8');
            return JSON.parse(content);
          } catch {
            return null;
          }
        });

        const results = await Promise.all(chunkPromises);
        for (const parsed of results) {
          if (parsed) {
            const facts = Array.isArray(parsed) ? parsed : (parsed.facts || []);
            for (const f of facts) {
              if (f.text) factTexts.push(String(f.text).toLowerCase());
              if (f.claim) factTexts.push(String(f.claim).toLowerCase());
            }
          }
        }
      }
    } catch (err) {}
  }

  for (const gap of inProgressGaps) {
    const keywords = gap.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
    if (keywords.length >= 2) {
      const regexes = keywords.map((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'));
      const match = factTexts.some((text) => regexes.every((re) => re.test(text)));
      if (match) {
        resolvedGaps.push(gap);
      }
    }
  }

  if (resolvedGaps.length > 0 && !options.dryRun) {
    // The vault scan takes a while, so apply the result to the registry as it is now.
    const lock = acquireLock(`${gapsPath}.lock`);
    try {
      let latestContent = fs.readFileSync(gapsPath, 'utf8');
      resolvedGaps = resolvedGaps.filter((gap) => {
        const next = replaceLine(latestContent, gap.raw, gap.raw.replace(/-\s*\[\s*\/\]/, '- [x]'));
        latestContent = next ?? latestContent;
        return next !== null;
      });
      writeFileAtomic(gapsPath, latestContent);
    } finally {
      lock.release();
    }
  }

  return { resolvedCount: resolvedGaps.length, resolvedGaps: resolvedGaps.map((gap) => gap.id) };
}

/**
 * Evaluates an action card as an autonomous research spike.
 * Grounds findings against local knowledge base (.kb_cache/knowledge.db) and AST call-graphs,
 * synthesizes an RFC document in outputDir, writes an outbox completion receipt to outboxDir,
 * and optionally comments on the card's GitHub issue.
 *
 * @param {Object} card - Action card data object
 * @param {Object} [options]
 * @param {string} [options.outputDir] - Target directory for RFC markdown (e.g. wiki/research)
 * @param {string} [options.outboxDir] - Target directory for completion receipts (e.g. trm-drive/inbox/outbox)
 * @param {boolean} [options.writeReceipt=false] - Whether to write completion receipt
 * @param {boolean} [options.commentOnIssue=false] - Whether to post RFC to GitHub issue
 * @param {boolean} [options.dryRun=false] - If true, avoids disk mutations and GitHub API calls
 * @param {string} [options.dbPath] - Optional custom path to SQLite database
 * @returns {Promise<{ status: string, cardId: string, rfcFilename: string, rfcPath: string, absoluteRfcPath: string, rfcContent: string, citations: string[], matchedDocuments: Array, receiptPath: string|null, dryRun: boolean }>}
 */
export async function evaluateActionCard(card, options = {}) {
  const cardId = card.action_id || card.id;
  if (!cardId) {
    throw new Error('evaluateActionCard: Card must have an id or action_id');
  }

  const rawTitle = card.title || (card.intent ? card.intent.replace(/_/g, ' ') : cardId);
  const title = String(rawTitle).trim();
  const description = (card.context && typeof card.context === 'object' && card.context.body)
    || card.summary
    || (card.context && typeof card.context === 'object' && card.context.raw_input)
    || (card.intent ? card.intent.replace(/_/g, ' ') : title);

  const gap = {
    id: cardId,
    localId: cardId,
    topicKey: slugifyTopicKey(title),
    title,
    description: String(description).trim(),
    status: 'in-progress'
  };

  const defaultOutputDir = path.resolve('C:/dev/kb-sync/wiki/research');
  const outputDir = options.outputDir ? path.resolve(options.outputDir) : defaultOutputDir;
  const defaultOutboxDir = path.resolve('C:/dev/trm-drive/inbox/outbox');
  const outboxDir = options.outboxDir ? path.resolve(options.outboxDir) : defaultOutboxDir;

  const candidateDbPaths = [
    options.dbPath,
    DEFAULT_DB_PATH,
    path.resolve('C:/dev/.kb_cache/knowledge.db'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.kb_cache/knowledge.db')
  ].filter(Boolean);

  let db = null;
  for (const p of candidateDbPaths) {
    if (fs.existsSync(p)) {
      try {
        db = getDatabase(p, { readonly: true });
        break;
      } catch {}
    }
  }

  let triageResult;
  try {
    triageResult = await triageGapAgainstCache(db, gap, options);
  } finally {
    if (db && typeof db.close === 'function') {
      try { db.close(); } catch {}
    }
  }

  const cleanId = String(cardId).toLowerCase().replace(/[^a-z0-9-_]/g, '-');
  const rfcFilename = cleanId.startsWith('rfc-') ? `${cleanId}.md` : `rfc-${cleanId}.md`;
  const rfcDiskPath = path.join(outputDir, rfcFilename);
  const rfcRefPath = `wiki/research/${rfcFilename}`;

  if (!options.dryRun) {
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    fs.writeFileSync(rfcDiskPath, triageResult.rfcContent, 'utf8');
  }

  let receiptDiskPath = null;
  if (!options.dryRun && (options.writeReceipt || options.outboxDir)) {
    if (!fs.existsSync(outboxDir)) {
      fs.mkdirSync(outboxDir, { recursive: true });
    }
    const receiptFilename = `receipt-${cardId}-completed.json`;
    receiptDiskPath = path.join(outboxDir, receiptFilename);
    const receiptPayload = {
      action_id: card.action_id || card.id,
      id: card.id || card.action_id,
      status: 'COMPLETED',
      completed_at: new Date().toISOString(),
      research_ref: rfcRefPath,
      issue_url: card.issue_url || null,
      summary: `Autonomous research spike completed. Synthesized ${rfcFilename} with ${triageResult.citations.length} citations.`
    };
    fs.writeFileSync(receiptDiskPath, JSON.stringify(receiptPayload, null, 2) + '\n', 'utf8');
  }

  if (!options.dryRun && options.commentOnIssue && card.issue_url) {
    try {
      const tmpFile = path.join(os.tmpdir(), `spike-rfc-${Date.now()}.md`);
      fs.writeFileSync(tmpFile, triageResult.rfcContent, 'utf8');
      try {
        execFileSync('gh', ['issue', 'comment', card.issue_url, '--body-file', tmpFile], {
          encoding: 'utf8',
          timeout: 20000,
          windowsHide: true
        });
      } finally {
        try { fs.unlinkSync(tmpFile); } catch {}
      }
    } catch (err) {
      console.warn(`[gap-triage-engine] Failed to post comment on issue ${card.issue_url}:`, err.message);
    }
  }

  return {
    status: 'COMPLETED',
    cardId,
    rfcFilename,
    rfcPath: rfcRefPath,
    absoluteRfcPath: rfcDiskPath,
    rfcContent: triageResult.rfcContent,
    citations: triageResult.citations,
    matchedDocuments: triageResult.matchedDocuments,
    receiptPath: receiptDiskPath || (outboxDir ? path.join(outboxDir, `receipt-${cardId}-completed.json`) : null),
    dryRun: Boolean(options.dryRun)
  };
}
