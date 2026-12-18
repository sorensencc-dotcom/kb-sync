// kb-sync/core/config.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFileAtomic } from './atomic-write.mjs';
import { updateJsonLocked } from '../modules/trm/storage/transaction-manager.mjs';
import { manifestNotebooks, notebookPartition } from './notebook-manifest.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CATEGORIES_PATH = path.join(__dirname, 'categories.json');
const MANIFEST_PATH = path.join(__dirname, '..', 'state', 'knowledge-plane-notebooks.json');
const DAILY_NOTEBOOK_FALLBACK_ID = '1b4861a3-931f-4632-8fc1-343a8dd37df8';

export const VALID_PARTITIONS = new Set(['historical', 'software_dev', 'personal_os', 'ops', 'sandbox']);

// Deliberately fails closed: a missing, unreadable, or unparseable
// categories.json throws rather than returning an empty registry. An empty
// registry looks valid to every caller (NOTEBOOK_TARGETS, resolveNotebookId,
// getMasterKbExclusions all build from it), so a silent fallback here used to
// mean routing quietly degraded to 'daily' for every category and master-kb
// domain isolation evaporated with no error anywhere in the pipeline (see
// kb-sync PR #16 review). If categories.json is genuinely unavailable, every
// caller needs to know immediately, not produce valid-looking wrong output.
export function loadCategoriesData() {
  if (!fs.existsSync(CATEGORIES_PATH)) {
    throw new Error(`CATEGORY_REGISTRY_UNAVAILABLE: categories.json not found at ${CATEGORIES_PATH}. Category routing and master-kb domain isolation cannot proceed without it.`);
  }
  let raw;
  try {
    raw = fs.readFileSync(CATEGORIES_PATH, 'utf8');
  } catch (err) {
    throw new Error(`CATEGORY_REGISTRY_UNAVAILABLE: Failed to read categories.json: ${err.message}`);
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`CATEGORY_REGISTRY_UNAVAILABLE: Failed to parse categories.json: ${err.message}`);
  }
}

export function validateCategoriesData(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('CATEGORY_INVARIANT_VIOLATION: Data must be a non-null object');
  }
  if (!data.categories || typeof data.categories !== 'object') {
    throw new Error('CATEGORY_INVARIANT_VIOLATION: Missing categories object');
  }

  const seenTargets = new Map();
  const seenAliases = new Set();

  for (const [key, catDef] of Object.entries(data.categories)) {
    if (!catDef.target || typeof catDef.target !== 'string') {
      throw new Error(`CATEGORY_INVARIANT_VIOLATION: Category '${key}' missing valid 'target' UUID`);
    }
    if (!catDef.title || typeof catDef.title !== 'string') {
      throw new Error(`CATEGORY_INVARIANT_VIOLATION: Category '${key}' missing valid 'title' string`);
    }
    if (catDef.status !== 'canonical') {
      throw new Error(`CATEGORY_INVARIANT_VIOLATION: Category '${key}' must have status 'canonical'`);
    }
    if (catDef.partition !== undefined && !VALID_PARTITIONS.has(catDef.partition)) {
      throw new Error(`CATEGORY_INVARIANT_VIOLATION: Category '${key}' has invalid partition '${catDef.partition}'`);
    }

    // Check alias collisions
    if (Array.isArray(catDef.aliases)) {
      for (const alias of catDef.aliases) {
        const normAlias = alias.toLowerCase().trim();
        if (seenAliases.has(normAlias) && seenTargets.get(normAlias) !== catDef.target) {
          throw new Error(`CATEGORY_CONFLICT: Alias collision for '${normAlias}' across distinct categories`);
        }
        seenAliases.add(normAlias);
        seenTargets.set(normAlias, catDef.target);
      }
    }
  }

  // Validate placeholders if present
  if (data.placeholders && typeof data.placeholders === 'object') {
    for (const [pKey, pVal] of Object.entries(data.placeholders)) {
      if (!pKey.startsWith('placeholder::')) {
        throw new Error(`CATEGORY_INVARIANT_VIOLATION: Placeholder key '${pKey}' must start with 'placeholder::'`);
      }
      const validStatuses = ['unmapped', 'mapped', 'merged', 'retired'];
      if (!validStatuses.includes(pVal.status)) {
        throw new Error(`CATEGORY_INVARIANT_VIOLATION: Placeholder '${pKey}' invalid status '${pVal.status}'`);
      }
    }
  }

  return true;
}

export function saveCategoriesData(data, categoriesPath = CATEGORIES_PATH) {
  validateCategoriesData(data);
  try {
    writeFileAtomic(categoriesPath, JSON.stringify(data, null, 2));
  } catch (err) {
    throw new Error(`Failed to atomically save categories.json: ${err.message}`);
  }
}

// Read-modify-write of categories.json under its lock, so two writers (a live
// placeholder registration, the schema migration) cannot each write back a
// snapshot that drops the other's entries. The mutator gets the current file;
// it returns the object to save, or undefined to leave the file untouched.
export function updateCategoriesData(mutator, { categoriesPath = CATEGORIES_PATH, ...lockOptions } = {}) {
  return updateJsonLocked(
    categoriesPath,
    (current) => {
      const next = mutator(current);
      if (next === undefined) return undefined;
      validateCategoriesData(next);
      return next;
    },
    { ...lockOptions, skipWriteOnUndefined: true, throwOnReadError: true }
  );
}

export function buildNotebookTargetMap(categoriesData = loadCategoriesData()) {
  const map = {};
  const categories = categoriesData.categories || {};
  for (const [key, catDef] of Object.entries(categories)) {
    map[key.toLowerCase().trim()] = catDef.target;
    if (Array.isArray(catDef.aliases)) {
      for (const alias of catDef.aliases) {
        map[alias.toLowerCase().trim()] = catDef.target;
      }
    }
  }
  return map;
}

export const NOTEBOOK_TARGETS = buildNotebookTargetMap();

// Resolves a raw frontmatter category string (which may be a canonical key
// or any of its aliases, per core/categories.json) to its canonical key.
// Unknown categories are returned normalized but unchanged, since callers
// (e.g. domain-isolation exclusion sets) key off canonical names only.
export function resolveCategoryKey(category, categoriesData = loadCategoriesData()) {
  if (!category) return 'daily';
  const normalized = String(category).toLowerCase().trim();
  const categories = categoriesData.categories || {};
  if (categories[normalized]) return normalized;
  for (const [key, catDef] of Object.entries(categories)) {
    if (Array.isArray(catDef.aliases) && catDef.aliases.some((a) => a.toLowerCase().trim() === normalized)) {
      return key;
    }
  }
  return normalized;
}

// Canonical keys of categories that must never be bundled into the
// historical master-kb pack (see docs/targets isolation invariant). Driven
// by categories.json's `exclude_from_master_kb` flag rather than a
// hand-maintained list, so promoting a new non-historical category can't
// silently reopen the cross-domain leak this was added to close.
export function getMasterKbExclusions(categoriesData = loadCategoriesData()) {
  const excluded = new Set();
  const categories = categoriesData.categories || {};
  for (const [key, catDef] of Object.entries(categories)) {
    if (catDef.exclude_from_master_kb) excluded.add(key);
  }
  return excluded;
}

export function resolveNotebookId(category, options = {}) {
  const targets = options.categoriesData ? buildNotebookTargetMap(options.categoriesData) : NOTEBOOK_TARGETS;
  const fallbackId = targets['daily'] || DAILY_NOTEBOOK_FALLBACK_ID;
  if (!category) return fallbackId;
  const normalized = String(category).toLowerCase().trim();
  return targets[normalized] || fallbackId;
}

function loadManifestDataSafe() {
  if (!fs.existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Resolves a notebook UUID, category key, alias, or notebook/category object
 * to its explicit domain partition ('historical' | 'software_dev' | 'personal_os' | 'ops' | 'sandbox'),
 * or null if unknown.
 */
export function getNotebookPartition(notebookOrIdOrCategory, options = {}) {
  if (!notebookOrIdOrCategory) return null;

  if (typeof notebookOrIdOrCategory === 'object') {
    const direct = notebookPartition(notebookOrIdOrCategory);
    if (direct && VALID_PARTITIONS.has(direct)) return direct;
  }

  const candidateId = typeof notebookOrIdOrCategory === 'object'
    ? (notebookOrIdOrCategory.uuid || notebookOrIdOrCategory.target || notebookOrIdOrCategory.notebook_id || '')
    : String(notebookOrIdOrCategory);
  const candidateKey = typeof notebookOrIdOrCategory === 'object'
    ? (notebookOrIdOrCategory.key || notebookOrIdOrCategory.slug || notebookOrIdOrCategory.category || '')
    : String(notebookOrIdOrCategory);

  const normId = String(candidateId).toLowerCase().trim();
  const normKey = String(candidateKey).toLowerCase().trim();

  const categoriesData = options.categoriesData || loadCategoriesData();
  const categories = categoriesData.categories || {};

  if (normId) {
    for (const catDef of Object.values(categories)) {
      if (String(catDef.target || '').toLowerCase().trim() === normId) {
        return VALID_PARTITIONS.has(catDef.partition) ? catDef.partition : null;
      }
    }
  }

  if (normKey) {
    const canonicalKey = resolveCategoryKey(normKey, categoriesData);
    const catDef = categories[canonicalKey];
    if (catDef) {
      return VALID_PARTITIONS.has(catDef.partition) ? catDef.partition : null;
    }
  }

  const manifestData = options.manifestData !== undefined ? options.manifestData : loadManifestDataSafe();
  if (manifestData) {
    for (const entry of manifestNotebooks(manifestData)) {
      const entryUuid = String(entry.uuid || '').toLowerCase().trim();
      const entryKey = String(entry.key || '').toLowerCase().trim();
      if ((normId && entryUuid === normId) || (normKey && entryKey === normKey)) {
        const p = notebookPartition(entry);
        return p && VALID_PARTITIONS.has(p) ? p : null;
      }
    }
  }

  return null;
}

export function isHistoricalNotebook(notebookOrIdOrCategory, options = {}) {
  return getNotebookPartition(notebookOrIdOrCategory, options) === 'historical';
}
