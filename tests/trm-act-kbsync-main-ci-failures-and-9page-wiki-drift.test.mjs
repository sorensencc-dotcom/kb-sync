/**
 * TRM TDD Test Contract: act-kbsync-main-ci-failures-and-9page-wiki-drift
 * Issue: https://github.com/sorensencc-dotcom/kb-sync/issues/217
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function sources(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(rel);
    return /\.(mjs|js|ts)$/.test(entry.name) ? [rel] : [];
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
