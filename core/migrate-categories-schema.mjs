#!/usr/bin/env node
// Additive migration for kb-sync/core/categories.json:
// - bumps schema version and adds a `rules` block (case_sensitive, max_category_depth,
//   unmapped_fallback) for the extraction-pipeline taxonomy work
// - optionally merges new canonical categories from a --seed file, each of which must
//   already carry a real `target` (NotebookLM UUID) and `title` -- this script never
//   invents one, since assigning a category's routing target is an operator decision
// - never touches existing categories/placeholders entries and never renames the
//   top-level `categories` key, since core/config.mjs's loadCategoriesData /
//   validateCategoriesData / buildNotebookTargetMap read that shape directly
//
// Usage:
//   node core/migrate-categories-schema.mjs                 # rules-only migration
//   node core/migrate-categories-schema.mjs --seed new.json # also merge new categories
//   node core/migrate-categories-schema.mjs --dry-run [--seed new.json]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCategoriesData, updateCategoriesData, VALID_PARTITIONS } from './config.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CATEGORIES_PATH = path.join(__dirname, 'categories.json');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_RULES = {
  case_sensitive: false,
  max_category_depth: 2,
  unmapped_fallback: 'uncategorized'
};

function parseArgs(argv) {
  const dryRun = argv.includes('--dry-run');
  const seedIdx = argv.indexOf('--seed');
  const seedPath = seedIdx !== -1 ? argv[seedIdx + 1] : null;
  if (seedIdx !== -1 && !seedPath) {
    throw new Error('--seed requires a file path');
  }
  return { dryRun, seedPath };
}

function loadSeedCategories(seedPath) {
  const resolved = path.resolve(process.cwd(), seedPath);
  const raw = fs.readFileSync(resolved, 'utf8');
  const seed = JSON.parse(raw);
  if (!seed || typeof seed !== 'object' || Array.isArray(seed)) {
    throw new Error(`Seed file must be a JSON object of {categoryKey: categoryDef}: ${resolved}`);
  }
  return seed;
}

// Mirrors the alias-collision check in config.mjs validateCategoriesData, run ahead of
// merge so a bad seed entry is rejected before it ever touches categories.json.
function checkAliasCollisions(existingCategories, seedCategories) {
  const seenAliases = new Map(); // normalized alias/key -> owning category key

  for (const [key, def] of Object.entries(existingCategories)) {
    seenAliases.set(key.toLowerCase().trim(), key);
    for (const alias of def.aliases || []) {
      seenAliases.set(alias.toLowerCase().trim(), key);
    }
  }

  const conflicts = [];
  for (const [key, def] of Object.entries(seedCategories)) {
    const normKey = key.toLowerCase().trim();
    if (seenAliases.has(normKey) && seenAliases.get(normKey) !== key) {
      conflicts.push(`seed category key '${key}' collides with existing category/alias '${seenAliases.get(normKey)}'`);
    }
    for (const alias of def.aliases || []) {
      const normAlias = alias.toLowerCase().trim();
      if (seenAliases.has(normAlias) && seenAliases.get(normAlias) !== key) {
        conflicts.push(`seed alias '${alias}' (category '${key}') collides with existing category/alias '${seenAliases.get(normAlias)}'`);
      }
      seenAliases.set(normAlias, key);
    }
    seenAliases.set(normKey, key);
  }
  return conflicts;
}

function validateSeedEntry(key, def) {
  const errors = [];
  if (typeof def.target !== 'string' || !UUID_RE.test(def.target)) {
    errors.push(`seed category '${key}' missing valid 'target' UUID -- assign a real NotebookLM notebook id or drop it from the seed and register it as a placeholder instead`);
  }
  if (!def.title || typeof def.title !== 'string') {
    errors.push(`seed category '${key}' missing valid 'title' string`);
  }
  if (def.status !== 'canonical') {
    errors.push(`seed category '${key}' must have status 'canonical'`);
  }
  if (def.partition !== undefined && !VALID_PARTITIONS.has(def.partition)) {
    errors.push(`seed category '${key}' has invalid partition '${def.partition}'`);
  }
  if (def.aliases !== undefined && (!Array.isArray(def.aliases) || def.aliases.some((alias) => typeof alias !== 'string' || !alias.trim()))) {
    errors.push(`seed category '${key}' 'aliases' must be an array of non-empty strings`);
  }
  return errors;
}

function applyMigration(current, seed) {
  validateCategoriesData(current); // fail loudly if the file is already inconsistent

  const migrated = {
    ...current,
    version: '2.0.0',
    rules: { ...DEFAULT_RULES, ...(current.rules || {}) },
    categories: { ...current.categories },
    placeholders: { ...(current.placeholders || {}) }
  };

  if (seed) {
    const collisions = checkAliasCollisions(migrated.categories, seed);
    if (collisions.length) {
      throw new Error(`Alias collisions between seed and existing categories: ${collisions.join('; ')}`);
    }

    for (const [key, def] of Object.entries(seed)) {
      if (migrated.categories[key]) {
        throw new Error(`Seed category '${key}' already exists in categories.json -- refusing to overwrite`);
      }
      migrated.categories[key] = def;
    }
  }

  validateCategoriesData(migrated); // re-validate the merged result against the live invariants
  return migrated;
}

function main() {
  const { dryRun, seedPath } = parseArgs(process.argv.slice(2));

  let seed = null;
  if (seedPath) {
    seed = loadSeedCategories(seedPath);
    const entryErrors = Object.entries(seed).flatMap(([key, def]) => validateSeedEntry(key, def));
    if (entryErrors.length) {
      console.error('[MIGRATE-CATEGORIES] Seed validation failed:');
      for (const err of entryErrors) console.error(`  - ${err}`);
      process.exit(1);
    }
  }

  if (dryRun) {
    const current = JSON.parse(fs.readFileSync(CATEGORIES_PATH, 'utf8'));
    const migrated = applyMigration(current, seed);
    console.log(JSON.stringify(migrated, null, 2));
    console.log(`\n[MIGRATE-CATEGORIES] Dry run OK. ${Object.keys(migrated.categories).length} categories, ${seed ? Object.keys(seed).length : 0} added from seed.`);
    return;
  }

  const backupPath = `${CATEGORIES_PATH}.bak-${Date.now()}`;

  // Run the migration directly against the locked latest snapshot so concurrent
  // placeholder registrations or earlier migrations are never overwritten. The
  // backup is copied under the same lock, so it holds exactly the file the
  // migration read: nothing written between the two can go missing from it.
  try {
    updateCategoriesData((latest) => {
      fs.copyFileSync(CATEGORIES_PATH, backupPath);
      return applyMigration(latest, seed);
    }, { categoriesPath: CATEGORIES_PATH });
  } catch (err) {
    throw new Error(`Failed to write migrated categories.json: ${err.message}`);
  }

  console.log(`[MIGRATE-CATEGORIES] Migrated to schema 2.0.0. Backup written to ${backupPath}.`);
}

main();
