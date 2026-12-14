/**
 * TRM TDD Test Contract: act-kbsync-main-ci-failures-and-9page-wiki-drift
 * Issue: https://github.com/sorensencc-dotcom/kb-sync/issues/217
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const runnerRel = path.join('scripts', 'notebooklm', 'ingest-nlm-runner.mjs');
const statusPath = path.join(root, 'modules', 'wiki', 'daily_status.json');
const vaultWiki = path.join(root, 'obsidian', 'vault', 'wiki');

function sources(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(rel);
    return /\.(mjs|js|ts)$/.test(entry.name) ? [rel] : [];
  });
}

function walkMarkdown(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkMarkdown(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

// A static import that leaves the checkout resolves on one machine and crashes CI at load time.
test('static relative imports stay inside the repository', () => {
  const escaping = [];
  for (const file of ['core', 'modules', 'scripts'].flatMap(sources)) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, specifier] of text.matchAll(/^(?:(?:import|export)\b[^'"=]*?\bfrom|import)\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const target = path.relative(root, path.resolve(root, path.dirname(file), specifier));
      if (target.startsWith('..')) escaping.push(`${file} -> ${specifier}`);
    }
  }
  assert.deepEqual(escaping, []);
});

test('ingest-nlm-runner loads on CI without the sibling google-notebook-client', async () => {
  const text = fs.readFileSync(path.join(root, runnerRel), 'utf8');
  assert.equal(
    /^(?:(?:import|export)\b[^'"=]*?\bfrom|import)\s*['"][^'"]*google-notebook-client[^'"]*['"]/m.test(text),
    false,
    'static import of google-notebook-client crashes Full Test Suite at load time',
  );
  const loaded = await import(pathToFileURL(path.join(root, runnerRel)).href);
  assert.equal(typeof loaded.acquireIngestLock, 'function');
});

test('committed wiki pages only reference the canonical kb-sync staging pack', () => {
  const invalid = [];
  for (const file of walkMarkdown(vaultWiki)) {
    const relativePath = path.relative(root, file).replaceAll('\\', '/');
    const text = fs.readFileSync(file, 'utf8');
    for (const [, stagedPath] of text.matchAll(/^- (?:Staged Pack|Staging Path): `([^`]*)`/gm)) {
      if (!stagedPath.includes('/_kb-sync-staging/kb-sync/') || stagedPath.includes('/.worktrees/')) {
        invalid.push(`${relativePath}: ${stagedPath}`);
      }
    }
  }
  assert.deepEqual(invalid, []);
});

test('daily_status.json reports zero wiki drift', () => {
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  const kb = status.kb_sync;
  assert.ok(kb && typeof kb === 'object');
  assert.ok(kb.drift_status === 'CLEAN' || kb.drift_status === 'NO_DRIFT', kb.drift_status);
  assert.equal(kb.drift_stale_pages, 0);
  assert.deepEqual(kb.drifted_files ?? [], []);
});
