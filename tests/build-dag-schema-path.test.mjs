import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runGC, validateGeneration } from '../scripts/build-dag.mjs';

// rootDir is the workspace above the repo in production and a temp dir here.
// Neither holds a schemas/ folder, so validateGeneration must find the repo's own.
function writeGeneration(rootDir, genId) {
  const dir = path.join(rootDir, '.nlm_pack', 'generations', genId);
  fs.mkdirSync(dir, { recursive: true });
  const sha = `sha256:${'0'.repeat(64)}`;
  const dagText = JSON.stringify({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    version: '2.0.0',
    metadata: {
      content_hash: sha,
      created_at: '2026-12-27T00:00:00.000Z',
      source_file_count: 1,
      total_nodes: 1,
      total_edges: 0,
      cycles_count: 0,
      generation_id: genId,
    },
    nodes: [{ id: 'node:file:readme.md', node_type: 'file', label: 'readme.md', path: 'readme.md', status: 'valid', target_kind: 'file', tags: [] }],
    edges: [],
  }, null, 2);
  const adjText = JSON.stringify({ version: '2.0.0', forward: { 'node:file:readme.md': [] }, reverse: { 'node:file:readme.md': [] } }, null, 2);
  const docText = `# KB-Sync Graph\nGen: ${genId}\n`;
  fs.writeFileSync(path.join(dir, 'dag.json'), dagText);
  fs.writeFileSync(path.join(dir, 'adjacency.json'), adjText);
  fs.writeFileSync(path.join(dir, 'KB_SYNC_DAG.md'), docText);
  const hash = text => crypto.createHash('sha256').update(text).digest('hex');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    generation_id: genId,
    sha256: sha,
    signatures: { 'dag.json': hash(dagText), 'adjacency.json': hash(adjText), 'KB_SYNC_DAG.md': hash(docText) },
  }));
}

test('validateGeneration reads schemas from the repo, not from rootDir', () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-dag-schema-'));
  try {
    assert.equal(fs.existsSync(path.join(rootDir, 'schemas')), false);
    assert.equal(validateGeneration(rootDir, 'missing_gen'), false);
    writeGeneration(rootDir, 'gen_valid');
    assert.equal(validateGeneration(rootDir, 'gen_valid'), true);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});

test('runGC keeps valid generations when rootDir has no schemas folder', () => {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-dag-gc-'));
  try {
    writeGeneration(rootDir, 'gen_valid');
    runGC(rootDir);
    assert.equal(fs.existsSync(path.join(rootDir, '.nlm_pack', 'generations', 'gen_valid')), true);
  } finally {
    fs.rmSync(rootDir, { recursive: true, force: true });
  }
});
