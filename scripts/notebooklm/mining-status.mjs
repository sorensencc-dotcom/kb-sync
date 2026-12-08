/**
 * Records which notebooks a synthesis run actually mined.
 *
 * The TRM vault registry is the source of truth: the daily status aggregator
 * derives `last_mined` from its `last_mined_at`. Existing daily_status.json
 * copies are patched too, so they do not wait for the next aggregation.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateJsonLocked } from '../../modules/trm/storage/transaction-manager.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const DEFAULT_VAULT_REGISTRY_PATH = path.join(
  process.env.TRM_VAULT_ROOT || path.join(os.homedir(), 'trm-vault'),
  'notebooklm-registry.json',
);

export const DEFAULT_STATUS_PATHS = [
  path.resolve(REPO_ROOT, '..', '_status-feed', 'daily_status.json'),
  path.resolve(REPO_ROOT, '..', 'icf', 'dashboard', 'daily_status.json'),
  path.join(REPO_ROOT, 'modules', 'wiki', 'daily_status.json'),
];

// updateJsonLocked treats an unparseable file as {}, so check first and never
// replace a file whose notebook list cannot be read.
function patchNotebooks(filePath, selectList, mutate, generatedAt = null) {
  try {
    if (!Array.isArray(selectList(JSON.parse(fs.readFileSync(filePath, 'utf8'))))) return null;
    return updateJsonLocked(filePath, (data) => {
      const list = selectList(data);
      if (!Array.isArray(list)) throw new Error('notebook list disappeared during update');
      let changed = false;
      list.forEach((notebook) => {
        if (mutate(notebook)) changed = true;
      });
      if (changed && generatedAt) data.generated_at = generatedAt;
      return data;
    });
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[MINING-STATUS] Skipped ${filePath}: ${err.message}`);
    return null;
  }
}

export function readLastMined(registryPath = DEFAULT_VAULT_REGISTRY_PATH) {
  try {
    const { notebooks } = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
    return new Map(notebooks.map((n) => [n.notebook_id, n.last_mined_at]));
  } catch {
    return new Map();
  }
}

export function recordNotebooksMined(uuids, {
  now = new Date(),
  registryPath = DEFAULT_VAULT_REGISTRY_PATH,
  statusPaths = DEFAULT_STATUS_PATHS,
} = {}) {
  const mined = new Set(uuids);
  const minedAt = now.toISOString();

  patchNotebooks(registryPath, (data) => data?.notebooks, (notebook) => {
    if (!mined.has(notebook.notebook_id) || notebook.last_mined_at === minedAt) return false;
    notebook.last_mined_at = minedAt;
    return true;
  });

  const lastMined = readLastMined(registryPath);
  for (const statusPath of statusPaths) {
    patchNotebooks(statusPath, (data) => data?.trm_intelligence?.notebooks, (notebook) => {
      const latest = [notebook.last_mined, lastMined.get(notebook.id), mined.has(notebook.id) ? minedAt : null]
        .filter(Boolean)
        .sort((a, b) => Date.parse(a) - Date.parse(b))
        .pop();
      if (!latest) return false;
      const age = Math.max(0, Math.round((now - Date.parse(latest)) / 360000) / 10);
      if (notebook.last_mined === latest && notebook.last_mined_age_hours === age) return false;
      notebook.last_mined = latest;
      notebook.last_mined_age_hours = age;
      return true;
    }, minedAt);
  }
}
