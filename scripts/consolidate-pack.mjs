#!/usr/bin/env node
// ==============================================================================
// Thematic Knowledge Pack Consolidator (Stage 6)
// Emits modular packs into .nlm_pack/ partitioned by research category:
// - .nlm_pack/pack_willow_run.txt      (Target: CIC - Willow Run & Aviation Engineering)
// - .nlm_pack/pack_ford_politics.txt   (Target: CIC - Ford Executive Dynamics & Politics)
// - .nlm_pack/pack_post_war.txt        (Target: CIC - Post-War)
// - .nlm_pack/pack_willys_overland.txt (Target: CIC - Willys-Overland)
// - .nlm_pack/pack_master_kb.txt       (Target: CIC-KB)
// Injects Evidence-Mode Fact Registries at the header of each pack within
// strict chunk ceilings (<= 380 KiB total, <= 38 KiB fact registry).
// ==============================================================================

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { NOTEBOOK_TARGETS, resolveNotebookId, resolveCategoryKey, getMasterKbExclusions } from '../core/config.mjs';
import { partitionPackIntoChunks, MAX_PACK_BYTES, MAX_FACT_REGISTRY_BYTES, MAX_PACK_WORDS, HARD_NLM_WORD_LIMIT } from '../core/nlm-chunker.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const COLOR = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', reset: '\x1b[0m' };
const logInfo = (msg) => console.log(`${COLOR.green}[CONSOLIDATE-PACK] [INFO]${COLOR.reset} ${msg}`);
const logWarn = (msg) => console.log(`${COLOR.yellow}[CONSOLIDATE-PACK] [WARN]${COLOR.reset} ${msg}`);
const logError = (msg) => console.error(`${COLOR.red}[CONSOLIDATE-PACK] [ERROR]${COLOR.reset} ${msg}`);

export { MAX_FACT_REGISTRY_BYTES, MAX_PACK_BYTES, MAX_PACK_WORDS, HARD_NLM_WORD_LIMIT };

export const THEMATIC_PACK_MAP = [
  {
    category: 'willow-run',
    filename: 'pack_willow_run.txt',
    notebookId: NOTEBOOK_TARGETS['willow-run'],
    title: 'CIC - Willow Run & Aviation Engineering'
  },
  {
    category: 'ford-politics',
    filename: 'pack_ford_politics.txt',
    notebookId: NOTEBOOK_TARGETS['ford-politics'],
    title: 'CIC - Ford Executive Dynamics & Politics'
  },
  {
    category: 'post-war',
    filename: 'pack_post_war.txt',
    notebookId: NOTEBOOK_TARGETS['post-war'],
    title: 'CIC - Post-War'
  },
  {
    category: 'willys-overland',
    filename: 'pack_willys_overland.txt',
    notebookId: NOTEBOOK_TARGETS['willys-overland'],
    title: 'CIC - Willys-Overland'
  },
  {
    category: 'cuba-claims',
    filename: 'pack_cuba_claims.txt',
    notebookId: NOTEBOOK_TARGETS['cuba-claims'],
    title: 'CIC - Cuban Seizures & Retired Assets'
  },
  {
    category: 'miami-estate',
    filename: 'pack_miami_estate.txt',
    notebookId: NOTEBOOK_TARGETS['miami-estate'],
    title: 'CIC - Miami Estate & Florida Retirement'
  },
  {
    category: 'assembly-line',
    filename: 'pack_assembly_line.txt',
    notebookId: NOTEBOOK_TARGETS['assembly-line'],
    title: 'CIC - Rouge, Model T & Moving Assembly Line'
  },
  {
    category: 'daily',
    filename: 'pack_daily.txt',
    notebookId: NOTEBOOK_TARGETS['daily'] || '1b4861a3-931f-4632-8fc1-343a8dd37df8',
    title: 'CIC - Daily Research (Buffer/Intake)'
  },
  {
    category: 'master-kb',
    filename: 'pack_master_kb.txt',
    notebookId: NOTEBOOK_TARGETS['master-kb'],
    title: 'CIC-KB (Engineering, AI & Platform Knowledge Base)'
  },
  {
    category: 'personal-os',
    filename: 'pack_personal_os.txt',
    notebookId: NOTEBOOK_TARGETS['personal-os'],
    title: 'Personal OS (Household, Utilities, Florida Logistics)'
  },
  {
    category: 'sigil',
    filename: 'pack_sigil.txt',
    notebookId: NOTEBOOK_TARGETS.sigil,
    title: 'Sigil Protocol & Federation'
  },
  {
    category: 'governance',
    filename: 'pack_governance.txt',
    notebookId: NOTEBOOK_TARGETS.governance,
    title: 'KB - Governance'
  },
  {
    category: 'operations',
    filename: 'pack_operations.txt',
    notebookId: NOTEBOOK_TARGETS.operations,
    title: 'KB - Operations'
  },
  {
    category: 'modules',
    filename: 'pack_modules.txt',
    notebookId: NOTEBOOK_TARGETS.modules,
    title: 'KB - Modules'
  },
  {
    category: 'meta',
    filename: 'pack_meta.txt',
    notebookId: NOTEBOOK_TARGETS.meta,
    title: 'KB - Meta'
  },
  {
    category: 'targets',
    filename: 'pack_targets.txt',
    notebookId: NOTEBOOK_TARGETS.targets,
    title: 'KB - Targets'
  },
  {
    category: 'ironledger',
    filename: 'pack_ironledger.txt',
    notebookId: NOTEBOOK_TARGETS.ironledger,
    title: 'IronLedger Architecture'
  }
];


const SOURCE_FILE_PACK_CATEGORIES = new Map([
  ['scripts/notebooklm/scan-nlm-deletion-policy.mjs', 'governance'],
  ['tests/notebooklm-deletion-policy.test.mjs', 'governance'],
  ['scripts/pipeline/sync-rolling-ledgers.mjs', 'operations'],
  ['tests/sync-rolling-ledgers.test.mjs', 'operations'],
  ['modules/obsidian/synthesize-wiki.ts', 'targets'],
  ['core/targets.mjs', 'targets'],
  ['scripts/nlm-pack-replace-gate.mjs', 'targets'],
  ['wiki/concepts/ironledger-architecture.md', 'ironledger'],
]);

const SOURCE_FILE_PACK_PATTERNS = [
  { category: 'operations', pattern: /^scripts\/(?:schedule-task-wrapper-[^/]+\.ps1|register-[^/]+-task\.ps1|pipeline\/[^/]+\.mjs)$/ },
];

function resolveSourceFilePackCategory(sourceFile, relPath) {
  const exact = SOURCE_FILE_PACK_CATEGORIES.get(sourceFile) || SOURCE_FILE_PACK_CATEGORIES.get(relPath);
  if (exact) return exact;
  if (!sourceFile) return null;
  const matched = SOURCE_FILE_PACK_PATTERNS.find(({ pattern }) => pattern.test(sourceFile));
  return matched ? matched.category : null;
}

// Filename patterns for packs whose notes are rarely tagged with their own
// frontmatter category. Those notes ship as `research`, which resolves to daily.
const FILENAME_BUCKET_PATTERNS = [
  { bucket: 'willow-run', pattern: /\bwillow[-_ ]?run/i },
  { bucket: 'ford-politics', pattern: /\bford[-_ ]?(?:executive|politics)/i },
  { bucket: 'post-war', pattern: /post[-_ ]?war/i },
  { bucket: 'willys-overland', pattern: /willys/i },
  { bucket: 'cuba-claims', pattern: /cuba(?:n[-_ ]?seizures|[-_ ]?claims)?/i },
  { bucket: 'miami-estate', pattern: /miami[-_ ]?estate/i },
  { bucket: 'assembly-line', pattern: /(?:moving[-_ ]?)?assembly[-_ ]?line/i }
];

// `daily` is the catch-all category (`research` resolves to it), so it does not block filename matching.
const EXPLICIT_BUCKETS = new Set([
  'willow-run',
  'ford-politics',
  'post-war',
  'willys-overland',
  'cuba-claims',
  'miami-estate',
  'assembly-line'
]);

const SOFTWARE_ENTITY_RE = /\b(?:kb-sync|toolforge|sigil|rewrite-mcp|ironledger)--[a-z0-9._-]+/i;
const SOFTWARE_SCRIPT_PATH_RE = /\b(?:kb-sync\/)?(?:scripts|modules|core|tests|sync-tools)\/[a-z0-9._/-]+\.(?:mjs|cjs|js|ts|ps1|sh|py)\b/i;
const SOFTWARE_ENTITY_DOC_RE = /\bwiki\/entities\/[a-z0-9._/-]+\.md\b/i;
const SOFTWARE_DOMAIN_KEYWORD_RE = /\b(?:WebSockets?|Page Visibility API|FIX sessions?|KMS DEKs?|Graft AST|SAM mesh|Herdr PTY|Workstream H)\b|product:trm\/|docs\/kb\/notebooklm-sync\//i;
const OFFLINE_TEMPLATE_STUB_RE = /\bOfflineTemplateProvider\b|Offline draft template for/i;

export function isSoftwareEntityReference(relPath, content) {
  const searchText = `${String(relPath || '').replace(/\\/g, '/')}\n${typeof content === 'string' ? content : ''}`;
  return SOFTWARE_ENTITY_RE.test(searchText) || SOFTWARE_SCRIPT_PATH_RE.test(searchText);
}

/**
 * Detects software-plane keywords and cross-domain citations that must not enter
 * historical workstream packs (e.g. willow-run) or master-kb.
 */
export function isSoftwareDomainContamination(relPath, content) {
  const searchText = `${String(relPath || '').replace(/\\/g, '/')}\n${typeof content === 'string' ? content : ''}`;
  return SOFTWARE_DOMAIN_KEYWORD_RE.test(searchText);
}

/**
 * Lower-cased frontmatter status with any YAML inline comment (` # ...`) removed,
 * so `status: quarantined # pending review` still reads as quarantined.
 */
function normalizeFrontmatterStatus(value) {
  return String(value || '').replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '').toLowerCase().trim();
}

const DOCUMENTARY_NOTEBOOK_IDS = [
  '6fd7c40b-df90-444b-9c7a-a64682925856', // willow-run
  '0caf6707-f8f2-4d2a-acd2-020acead55ba', // ford-politics
  '9c469910-a900-43a4-877c-a43c9f545b5f', // post-war
  'fd4ebe29-9440-4f4b-97cf-0184ffbe29a0', // willys-overland
  'c8360946-dbee-4a2c-b622-7f89b05695b0', // cuba-claims
  '64949154-5892-4fa4-9ad0-e48b2bf5cc6c', // miami-estate
  '70be0df3-c58a-4711-b4d3-1e4b8726faf7'  // assembly-line
];

const DOCUMENTARY_CATEGORIES = new Set(EXPLICIT_BUCKETS);

const DOCUMENTARY_TARGET_PATTERNS = [
  ...DOCUMENTARY_NOTEBOOK_IDS.map((id) => new RegExp(id, 'i')),
  /\bpack_(?:willow_run|ford_politics|executive_dynamics|post_war|willys_overland|cuba_claims|cuban_seizures|miami_estate|assembly_line|cork_foundry)\.txt\b/i,
  /\bCIC\s*-\s*(?:Willow Run|Ford Executive|Post-War|Willys-Overland|Cuban Seizures|Miami Estate|Rouge,\s*Model T)/i,
  /\bcast-iron-charlie-research-logs\b/i
];

const MASTER_KB_EXCLUDED_PATHS = new Set([
  'trm-research-gaps.md',
  'wiki/research/cic-archival-audit-cork-operations-investigation.md',
  'wiki/research/rfc-gap-04-dodge-brothers-vs-henry-ford-g.md',
  'wiki/research/rfc-gap-05-harry-bennett-service-departme.md',
  'wiki/research/cic-ford-executive-dynamics-undersourced-assertions.md',
  'wiki/research/cuban-seizures-and-retired-assets-overview.md',
  'wiki/research/rfc-gap-02--cic-daily-research-adjacent-t.md',
  'wiki/research/rfc-gap-07-the-danish-pipeline-transatlantic-telemetry.md',
  'wiki/research/ford-socony-vacuum.md',
  'wiki/research/sorensen-monday-keelhauling-gap-03.md',
  'wiki/research/fcsc-cuban-telephone.md',
  'wiki/research/fcsc-moa-bay.md',
  'wiki/research/properties/sorensen-cuban-estate-fcsc.md',
  'wiki/research/willys-five-contradictions-lock.md',
  'wiki/research/ferguson-bfrc-search-plan.md',
  'adjacent-topics.md',
  'under-sourced.md',
  'follow-up.md'
]);

const MASTER_KB_EXCLUDED_PREFIXES = [
  'wiki/research/properties/',
  'wiki/research/daily/'
];

/**
 * Returns true when a note targets a Cast Iron Charlie documentary notebook
 * or belongs to an explicitly excluded documentary path/prefix.
 * Generic `category: research` (which aliases to `daily`) stays eligible
 * unless its path, filename, or target metadata is documentary.
 */
export function isDocumentaryTargetForMasterKb(relPath, content, fm = {}, resolvedCat = '') {
  const normPath = String(relPath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const lowerPath = normPath.toLowerCase();
  const baseName = path.posix.basename(lowerPath);

  if (MASTER_KB_EXCLUDED_PATHS.has(lowerPath) || MASTER_KB_EXCLUDED_PATHS.has(baseName)) {
    return true;
  }
  if (MASTER_KB_EXCLUDED_PREFIXES.some((prefix) => lowerPath.startsWith(prefix))) {
    return true;
  }
  if (DOCUMENTARY_CATEGORIES.has(resolvedCat)) {
    return true;
  }
  if (resolveFilenameBuckets(resolvedCat, normPath).length > 0) {
    return true;
  }

  const targetFields = [
    fm.target_notebook,
    fm['Target NotebookLM Notebook'],
    fm['Target Knowledge Pack'],
    fm.category
  ]
    .filter(Boolean)
    .join('\n');

  const notebookRowMatch = typeof content === 'string'
    ? content.match(/^\|\s*\*\*Notebook\*\*\s*\|.*$/im)
    : null;
  const searchTarget = `${targetFields}\n${notebookRowMatch ? notebookRowMatch[0] : ''}`;

  return DOCUMENTARY_TARGET_PATTERNS.some((re) => re.test(searchTarget));
}

/**
 * Evaluates master-kb Promotion Gates (Engineering, AI & Platform KB):
 * 1. Domain Isolation: excludes categories flagged exclude_from_master_kb
 * 2. Status: excludes draft and quarantined notes
 * 3. Verification Status: excludes contradicted, single-sourced, and unverified notes
 * 4. Documentary Exclusion: excludes Cast Iron Charlie documentary targets/paths
 * 5. Entity/Stub Isolation: blocks wiki/entities/, wiki/kb-sync/, and offline template stubs
 *    while allowing engineering/AI/platform keywords (e.g. WebSockets, KMS DEKs) in master-kb.
 */
export function passesMasterKbPromotionGates(relPath, content, fm = {}, nonHistoricalCategories = getMasterKbExclusions(), resolvedCat = resolveCategoryKey(fm?.category || '')) {
  if (nonHistoricalCategories.has(resolvedCat)) return { allowed: false, reason: 'non-historical-category' };
  const status = normalizeFrontmatterStatus(fm.status);
  if (status === 'draft' || status === 'quarantined') return { allowed: false, reason: `status-${status}` };
  const verStatus = String(fm.verification_status || '').toLowerCase().trim();
  if (verStatus === 'contradicted' || verStatus === 'single-sourced' || verStatus === 'unverified') {
    return { allowed: false, reason: `verification-${verStatus}` };
  }
  if (isDocumentaryTargetForMasterKb(relPath, content, fm, resolvedCat)) {
    return { allowed: false, reason: 'documentary-target' };
  }
  const normPath = String(relPath || '').replace(/\\/g, '/').toLowerCase();
  if (normPath.startsWith('wiki/entities/') || normPath.startsWith('wiki/kb-sync/') || (typeof content === 'string' && OFFLINE_TEMPLATE_STUB_RE.test(content))) {
    return { allowed: false, reason: 'software-contamination' };
  }
  return { allowed: true, reason: null };
}

/**
 * Detects software script paths and entity-inventory notes that must never
 * enter historical CIC or CIC - Daily Research packs.
 * `sourceRepository` is the wiki's home-repo stamp, so it is not a leak.
 */
export function isSoftwareEntityLeak(relPath, content, _frontmatter = {}) {
  const normPath = String(relPath || '').replace(/\\/g, '/').toLowerCase();
  if (normPath.startsWith('wiki/entities/') || normPath.startsWith('wiki/kb-sync/')) return true;
  if (typeof content !== 'string') return false;
  return (
    isSoftwareEntityReference(normPath, content) ||
    SOFTWARE_ENTITY_DOC_RE.test(content) ||
    OFFLINE_TEMPLATE_STUB_RE.test(content)
  );
}

/**
 * Returns the filename-matched buckets for a note that has no explicit
 * thematic frontmatter category. A note matching several patterns lands in each.
 * @param {string} resolvedCategory category after resolveCategoryKey
 * @param {string} relPath repo-relative note path
 * @param {Set<string>} nonHistoricalCategories categories barred from historical packs
 * @returns {string[]}
 */
export function resolveFilenameBuckets(resolvedCategory, relPath, nonHistoricalCategories = new Set()) {
  if (EXPLICIT_BUCKETS.has(resolvedCategory) || nonHistoricalCategories.has(resolvedCategory)) return [];
  const base = path.posix.basename(String(relPath).replace(/\\/g, '/'));
  return FILENAME_BUCKET_PATTERNS.filter(({ pattern }) => pattern.test(base)).map(({ bucket }) => bucket);
}

/**
 * Computes SHA-256 hash of a string.
 * @param {string} content
 * @returns {string} Hex hash
 */
export function computeSha256(content) {
  return crypto.createHash('sha256').update(content || '', 'utf8').digest('hex');
}

/**
 * Formats a single fact entry for the Evidence-Mode Fact Registry.
 * @param {Object} fact
 * @returns {string}
 */
export function formatFactEntry(fact) {
  const status = fact.verification_status || 'verified';
  const shortHash = (fact.fact_id || '').replace(/^sha256:/, '').slice(0, 7);
  const anchor = fact.temporal_anchor ? ` | ${fact.temporal_anchor}` : '';
  const hashTag = shortHash ? ` [hash: ${shortHash}]` : '';
  return `- [${status}] ${fact.subject} | ${fact.predicate} | ${fact.object}${anchor}${hashTag}`;
}

/**
 * Formats the full Fact Registry section within the byte ceiling.
 * @param {Array<Object>} facts
 * @param {number} maxBytes
 * @returns {string}
 */
export function formatFactRegistrySection(facts = [], maxBytes = MAX_FACT_REGISTRY_BYTES) {
  if (!Array.isArray(facts) || facts.length === 0) return '';
  const headerLines = [
    '=== FACT REGISTRY (EVIDENCE MODE) ==='
  ];
  const footerLine = '================================================================================\n\n';

  const entries = [];
  let currentBytes = Buffer.byteLength(headerLines.join('\n') + '\n' + footerLine, 'utf8');
  let truncatedCount = 0;

  for (const fact of facts) {
    const line = formatFactEntry(fact);
    const lineBytes = Buffer.byteLength(line + '\n', 'utf8');
    if (currentBytes + lineBytes > maxBytes) {
      truncatedCount++;
      continue;
    }
    entries.push(line);
    currentBytes += lineBytes;
  }

  if (truncatedCount > 0) {
    logWarn(`Fact registry capped: ${truncatedCount} fact(s) truncated to stay within ${(maxBytes / 1024).toFixed(1)} KiB ceiling.`);
  }

  if (entries.length === 0) return '';

  return `${headerLines.join('\n')}\n${entries.join('\n')}\n${footerLine}`;
}

/**
 * Loads and filters settled facts for a specific pack category.
 * @param {string} rootDir
 * @param {string} categoryKey
 * @param {Array<Object>} constituentItems
 * @param {Set<string>} nonHistoricalCategories
 * @param {Set<string>} excludedSources repo-relative note paths barred from this pack
 *   (quarantined, partition-blocked, or rejected by promotion gates); their facts are dropped.
 * @returns {Array<Object>}
 */
export function loadScopedFacts(rootDir, categoryKey, constituentItems = [], nonHistoricalCategories = new Set(), excludedSources = new Set()) {
  const stagingPaths = [
    path.join(rootDir, '_kb-sync-staging', 'trm', 'settled_facts.json'),
    path.join(rootDir, '_kb-sync-staging', 'settled_facts.json')
  ];

  let rawFacts = [];
  for (const p of stagingPaths) {
    if (fs.existsSync(p)) {
      try {
        const raw = fs.readFileSync(p, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          rawFacts = parsed;
          break;
        } else if (parsed && Array.isArray(parsed.facts)) {
          rawFacts = parsed.facts;
          break;
        }
      } catch (err) {
        logWarn(`Could not parse settled facts from ${p}: ${err.message}`);
      }
    }
  }

  if (rawFacts.length === 0) {
    return [];
  }

  const targetPackDef = THEMATIC_PACK_MAP.find((p) => p.category === categoryKey);
  const targetAliases = new Set([categoryKey, ...(targetPackDef?.aliases || [])]);

  const itemMap = new Map();
  for (const item of constituentItems) {
    itemMap.set(item.relPath, item);
  }

  const diskHashCache = new Map();
  const validFacts = [];

  for (const fact of rawFacts) {
    if (!fact || !fact.subject || !fact.predicate || !fact.object) continue;

    const sourcePath = (fact.source_path || '').replace(/\\/g, '/');
    if (sourcePath && excludedSources.has(sourcePath)) continue;
    const matchedItem = itemMap.get(sourcePath);

    if (!matchedItem && categoryKey !== 'master-kb') {
      const factCat = resolveCategoryKey(fact.category || '');
      if (!targetAliases.has(factCat)) {
        continue;
      }
    }

    if (categoryKey === 'master-kb') {
      const factCat = resolveCategoryKey(fact.category || (matchedItem?.frontmatter?.category) || '');
      if (nonHistoricalCategories.has(factCat)) {
        continue;
      }
    }

    let status = fact.verification_status || 'verified';
    if (matchedItem) {
      const liveHash = computeSha256(matchedItem.content);
      if (fact.source_hash_sha256 && fact.source_hash_sha256 !== liveHash) {
        status = 'unanchored';
      }
    } else if (sourcePath) {
      let liveHash = diskHashCache.get(sourcePath);
      if (liveHash === undefined) {
        const fullPath = path.join(rootDir, sourcePath);
        if (fs.existsSync(fullPath)) {
          try {
            const content = fs.readFileSync(fullPath, 'utf8');
            liveHash = computeSha256(content);
          } catch {
            liveHash = null;
          }
        } else {
          liveHash = null;
        }
        diskHashCache.set(sourcePath, liveHash);
      }

      if (liveHash === null) {
        continue; // Exclude deleted or unreadable file facts
      }

      if (fact.source_hash_sha256 && fact.source_hash_sha256 !== liveHash) {
        status = 'unanchored';
      }
    }

    validFacts.push({
      ...fact,
      verification_status: status
    });
  }

  // Deterministic sort: verified first, then unanchored, then by temporal_anchor descending
  validFacts.sort((a, b) => {
    const priority = { verified: 0, extracted: 1, unanchored: 2 };
    const pA = priority[a.verification_status] ?? 3;
    const pB = priority[b.verification_status] ?? 3;
    if (pA !== pB) return pA - pB;
    return String(b.temporal_anchor || '').localeCompare(String(a.temporal_anchor || ''));
  });

  return validFacts;
}

export function extractFrontmatter(content) {
  if (typeof content !== 'string') return {};
  const parts = content.split(/^---\r?\n/m);
  if (parts.length < 3) return {};
  const fmRaw = parts[1];
  const data = {};
  for (const line of fmRaw.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_ -]+?)\s*:\s*(.*)$/);
    if (m) {
      data[m[1].trim()] = m[2].trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return data;
}

function findPackFamilyFiles(outDir, filename) {
  const base = filename.replace(/\.txt$/i, '').toLowerCase();
  const partRe = new RegExp(`^${base}_part\\d+\\.txt$`);
  return fs.readdirSync(outDir).filter((f) => {
    const lower = f.toLowerCase();
    return lower === `${base}.txt` || partRe.test(lower);
  });
}

// The kb-sync repo root. This file lives in scripts/, one level below it. The
// research corpus is <root>/wiki and the sync runner reads <root>/.nlm_pack first.
export const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');
export const DEFAULT_OUT_DIR = path.join(DEFAULT_ROOT_DIR, '.nlm_pack');

export function consolidatePacks(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT_DIR;
  const outDir = options.outDir || path.join(rootDir, '.nlm_pack');

  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  logInfo(`Consolidating thematic packs from root: ${rootDir}`);
  logInfo(`Output directory: ${outDir}`);

  // Collect candidate files from wiki
  const scanDirs = [
    path.join(rootDir, 'wiki')
  ];

  const candidateFiles = [];
  const trmGapsPath = path.join(rootDir, 'trm-research-gaps.md');
  if (fs.existsSync(trmGapsPath)) {
    candidateFiles.push(trmGapsPath);
  }

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git' && entry.name !== '_kb-sync-staging') {
          walk(full);
        }
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        candidateFiles.push(full);
      }
    }
  }

  for (const sDir of scanDirs) {
    walk(sDir);
  }

  logInfo(`Discovered ${candidateFiles.length} markdown source files.`);

  // Categories marked `exclude_from_master_kb` in core/categories.json (software,
  // personal-os, and KB-documentation domains) must never bundle into the
  // historical master-kb pack (see docs/targets isolation invariant).
  const NON_HISTORICAL_CATEGORIES = getMasterKbExclusions();

  // Parse and organize files by category
  const categorized = Object.fromEntries(THEMATIC_PACK_MAP.map((packDef) => [packDef.category, []]));

  let partitionBlocks = 0;
  let quarantineSkips = 0;
  // Notes barred from a pack must not reach it through the fact registry either.
  const quarantinedSources = new Set();
  const barredSources = Object.fromEntries(THEMATIC_PACK_MAP.map((packDef) => [packDef.category, new Set()]));
  const barFrom = (packCategory, relPath) => {
    if (barredSources[packCategory]) barredSources[packCategory].add(relPath);
  };

  for (const filePath of candidateFiles) {
    try {
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');
      const fm = extractFrontmatter(content);
      const status = normalizeFrontmatterStatus(fm.status);
      if (status === 'quarantined') {
        quarantineSkips += 1;
        quarantinedSources.add(relPath);
        continue;
      }

      const sourceFile = String(fm.sourceFile || '').replace(/\\/g, '/').replace(/^\.\//, '');
      const rawCat = String(fm.category || '').toLowerCase().trim();
      let cat = resolveSourceFilePackCategory(sourceFile, relPath)
        || resolveCategoryKey(fm.category || '');
      // Keep stub adapter metadata inventories out of KB - Targets so pack_targets.txt
      // reflects core target/gate sources (core/targets.mjs, nlm-pack-replace-gate.mjs).
      if (cat === 'targets' && rawCat === 'adapters' && fm.generationKind === 'metadata-inventory') {
        cat = 'modules';
      }

      const item = { relPath, filePath, content, frontmatter: fm };
      const softwareLeak = isSoftwareEntityLeak(relPath, content, fm);
      const softwareKeywordLeak = isSoftwareDomainContamination(relPath, content);

      // Software keywords are barred from every historical workstream pack, not only willow-run.
      if ((softwareLeak && (cat === 'daily' || cat === 'personal-os' || EXPLICIT_BUCKETS.has(cat))) || (EXPLICIT_BUCKETS.has(cat) && softwareKeywordLeak)) {
        partitionBlocks += 1;
        barFrom(cat, relPath);
      } else if (cat !== 'master-kb' && categorized[cat]) {
        categorized[cat].push(item);
      }

      if (softwareLeak) {
        barFrom('master-kb', relPath);
      } else {
        // Additive: notes tagged with a catch-all category still reach the
        // thematic packs when their filename names the topic, unless software-contaminated.
        for (const bucket of resolveFilenameBuckets(cat, relPath, NON_HISTORICAL_CATEGORIES)) {
          if (softwareKeywordLeak) {
            partitionBlocks += 1;
            barFrom(bucket, relPath);
            continue;
          }
          categorized[bucket].push(item);
        }

        // Master KB Promotion Gates: domain isolation, status/corroboration, and zero software contamination.
        const gate = passesMasterKbPromotionGates(relPath, content, fm, NON_HISTORICAL_CATEGORIES, cat);
        if (gate.allowed) {
          categorized['master-kb'].push(item);
        } else {
          barFrom('master-kb', relPath);
        }
      }
    } catch (err) {
      logWarn(`Could not read ${filePath}: ${err.message}`);
    }
  }

  if (partitionBlocks > 0) {
    logWarn(`[PARTITION-GUARD] Blocked ${partitionBlocks} software script or entity note(s) from historical packs.`);
  }
  if (quarantineSkips > 0) {
    logWarn(`[QUARANTINE-GUARD] Skipped ${quarantineSkips} quarantined note(s) from all packs.`);
  }

  const generatedPacks = [];

  for (const packDef of THEMATIC_PACK_MAP) {
    const items = categorized[packDef.category] || [];
    const excludedSources = new Set([...quarantinedSources, ...(barredSources[packDef.category] || [])]);
    const facts = loadScopedFacts(rootDir, packDef.category, items, NON_HISTORICAL_CATEGORIES, excludedSources);

    const shards = partitionPackIntoChunks(packDef, items, facts, {
      maxPackBytes: MAX_PACK_BYTES,
      maxFactBytes: MAX_FACT_REGISTRY_BYTES
    });

    const written = new Set();
    for (const shard of shards) {
      const packFile = path.join(outDir, shard.filename);
      fs.writeFileSync(packFile, shard.payload, 'utf8');
      written.add(shard.filename);
      const bytes = fs.statSync(packFile).size;

      if (bytes > MAX_PACK_BYTES) {
        logWarn(`Pack ${shard.filename} (${(bytes / 1024).toFixed(2)} KB) exceeds ${MAX_PACK_BYTES / 1024} KiB chunk boundary!`);
      } else if (shard.wordCount > HARD_NLM_WORD_LIMIT) {
        logWarn(`Pack ${shard.filename} (${shard.wordCount} words) exceeds ${HARD_NLM_WORD_LIMIT} NotebookLM hard word limit!`);
      } else if (shard.wordCount > MAX_PACK_WORDS) {
        logWarn(`Pack ${shard.filename} (${shard.wordCount} words) exceeds ${MAX_PACK_WORDS} soft word target!`);
      } else {
        logInfo(`✓ Emitted ${shard.filename} (${(bytes / 1024).toFixed(2)} KB, ${shard.wordCount} words, ${shard.itemCount} files, ${shard.factCount} facts) -> Target: ${packDef.notebookId}`);
      }

      generatedPacks.push({
        packDef,
        packFile,
        bytes,
        wordCount: shard.wordCount,
        fileCount: shard.itemCount,
        factCount: shard.factCount,
        shardIndex: shard.shardIndex || 1,
        totalShards: shard.totalShards || 1
      });
    }

    // The sync runner prefers _partN files over the single pack, so any family
    // file this build did not write would be uploaded as stale content.
    for (const stale of findPackFamilyFiles(outDir, packDef.filename)) {
      if (!written.has(stale)) {
        fs.unlinkSync(path.join(outDir, stale));
        logInfo(`Removed stale pack file ${stale}`);
      }
    }
  }

  return generatedPacks;
}

const mainFile = process.argv[1] ? fs.realpathSync(process.argv[1]) : '';
const thisFile = fs.realpathSync(__filename);
if (mainFile === thisFile) {
  try {
    consolidatePacks();
    logInfo('Thematic knowledge pack consolidation completed successfully.');
  } catch (err) {
    logError(`Consolidation failed: ${err.message}`);
    process.exit(1);
  }
}
