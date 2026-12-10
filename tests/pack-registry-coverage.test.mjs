import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMATIC_PACK_MAP } from '../scripts/consolidate-pack.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const registry = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'state', 'knowledge-plane-notebooks.json'), 'utf8')
);

// The research and ops syncs upload whatever consolidate-pack.mjs wrote. A
// notebook that expects a pack nobody builds is skipped with a WARN on every run.
test('every sync notebook that expects a pack has a builder in THEMATIC_PACK_MAP', () => {
  const built = new Set(THEMATIC_PACK_MAP.map((p) => p.filename.replace(/\.txt$/i, '')));
  const missing = [];
  for (const [clusterName, cluster] of Object.entries(registry.clusters || {})) {
    if (cluster.execution_target !== 'research_sync' && clusterName !== 'cluster_d_canonical_standards') continue;
    for (const nb of cluster.notebooks || []) {
      if (nb.has_pack === false || nb.pack_writer === 'master' || nb.skip_ops_pack_sync === true) continue;
      if (!built.has(nb.pack_family)) missing.push(`${clusterName}/${nb.key} -> ${nb.pack_family}`);
    }
  }
  assert.deepEqual(missing, [], `notebooks expect packs no builder emits:\n${missing.join('\n')}`);
});

test('governance, operations, modules, and meta notebooks are enabled and map to generated pack families', () => {
  const packs = new Map(THEMATIC_PACK_MAP.map((pack) => [pack.category, pack]));
  for (const [key, uuid] of [
    ['governance', 'b42534be-a208-437e-828e-dad645631c66'],
    ['operations', '1ab8f1a2-f066-4246-8489-75f223d5f9d2'],
    ['modules', '096b5b92-55d0-44b2-b074-3b3fef0a0d12'],
    ['meta', '30f80cc0-80f7-421a-a79b-c510d98aaf94'],
  ]) {
    const notebook = Object.values(registry.clusters || {})
      .flatMap((cluster) => cluster.notebooks || [])
      .find((entry) => entry.key === key);
    const pack = packs.get(key);
    assert.ok(notebook, `missing ${key} notebook registry entry`);
    assert.equal(notebook.uuid, uuid);
    assert.equal(notebook.has_pack, true);
    assert.ok(pack, `missing ${key} pack builder`);
    assert.equal(pack.filename, `pack_${key}.txt`);
    assert.equal(pack.notebookId, uuid);
  }
});
