import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_STATUSES,
  normalizeLegacyFrontmatterContent,
  parseWikiFrontmatter
} from '../modules/wiki/frontmatter.mjs';
import {
  ALLOWED_CATEGORIES as CONTRACT_CATEGORIES,
  ALLOWED_STATUSES as CONTRACT_STATUSES
} from '../modules/wiki/validate-contract.mjs';
import {
  ALLOWED_CATEGORIES as GUARD_CATEGORIES,
  ALLOWED_STATUSES as GUARD_STATUSES,
  parseDocument,
  validateAllowedDiff
} from '../modules/wiki/normalized-diff-guard.mjs';
import { autohealMetadata } from '../modules/wiki/autoheal-engine.mjs';
import { collectEntitySources } from '../modules/wiki/entity-synthesizer.ts';

test('parseWikiFrontmatter coerces unquoted numeric title to string while rejecting arrays', () => {
  const numeric = '---\ntitle: 202607152134\ncategory: wiki\nstatus: active\nsourceRepository: kb-sync\n---\nBody\n';
  const parsed = parseWikiFrontmatter(numeric);
  assert.equal(parsed.frontmatter.title, '202607152134');

  const arr = '---\ntitle: [not, a, title]\ncategory: wiki\nstatus: active\nsourceRepository: kb-sync\n---\nBody\n';
  assert.throws(() => parseWikiFrontmatter(arr), /title must be a string/);
});

test('autohealMetadata recovers rfc-gap frontmatter with \\$ escape and embedded quotes in title', async () => {
  const dollarTitle = '---\ntitle: "RFC: GAP-01 - Inaccurate Total (\\$1.2 Million vs. \\$8 Million)"\ncategory: "research"\nstatus: "draft"\nsourceRepository: kb-sync\n---\nBody\n';
  const healedDollar = await autohealMetadata('wiki/research/rfc-gap-dollar.md', dollarTitle, { index: new Map() });
  assert.ok(healedDollar.content.includes('$1.2 Million'));

  const innerQuoteTitle = '---\ntitle: "RFC: GAP-01 - **Quote: "hello" world"\ncategory: "research"\nstatus: "draft"\nsourceRepository: kb-sync\n---\nBody\n';
  const healedQuote = await autohealMetadata('wiki/research/rfc-gap-quote.md', innerQuoteTitle, { index: new Map() });
  assert.ok(healedQuote.content.includes('hello'));
});

test('ALLOWED_CATEGORIES and ALLOWED_STATUSES share one canonical source across wiki modules', () => {
  assert.equal(CONTRACT_CATEGORIES, ALLOWED_CATEGORIES);
  assert.equal(CONTRACT_STATUSES, ALLOWED_STATUSES);
  assert.equal(GUARD_CATEGORIES, ALLOWED_CATEGORIES);
  assert.equal(GUARD_STATUSES, ALLOWED_STATUSES);
});

test('normalizeLegacyFrontmatterContent normalizes knowledge->wiki, drop->draft, and injects missing header', () => {
  const legacy = '---\ntitle: Legacy\ncategory: "knowledge"\nstatus: drop\n---\nBody text\n';
  const fixed = normalizeLegacyFrontmatterContent(legacy, {
    title: 'Legacy',
    defaultCategory: 'wiki',
    createdAt: '2026-12-18'
  });
  assert.equal(fixed.changed, true);
  assert.equal(fixed.action, 'fixed');
  assert.match(fixed.content, /category: "wiki"/);
  assert.match(fixed.content, /status: "draft"/);

  const bare = '# Hello\nWorld\n';
  const added = normalizeLegacyFrontmatterContent(bare, {
    title: 'Hello',
    defaultCategory: 'research',
    createdAt: '2026-12-18'
  });
  assert.equal(added.changed, true);
  assert.equal(added.action, 'added');
  assert.match(added.content, /category: "research"/);
});

test('normalized-diff-guard parseDocument parses YAML arrays and colon titles without naive split', () => {
  const doc = '---\ntitle: "Topic: subtopic"\ntags:\n  - alpha\n  - beta\ncategory: invalid\n---\n\n# Body\n';
  const parsed = parseDocument(doc);
  assert.equal(parsed.frontmatter.title, 'Topic: subtopic');
  assert.deepEqual(parsed.frontmatter.tags, ['alpha', 'beta']);

  const repaired = '---\ntitle: "Topic: subtopic"\ntags:\n  - alpha\n  - beta\ncategory: wiki\n---\n\n# Body\n';
  const res = validateAllowedDiff(doc, repaired, [{ rule_id: 'CATEGORY_ENUM_INVALID', field: 'category' }]);
  assert.equal(res.valid, true);
});

test('collectEntitySources skips leading-dot filenames and directories', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'entity-dotfiles-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const scriptsDir = path.join(tmp, 'scripts');
  fs.mkdirSync(path.join(scriptsDir, '.hidden-dir'), { recursive: true });
  fs.writeFileSync(path.join(scriptsDir, '.catalog.json'), '{}');
  fs.writeFileSync(path.join(scriptsDir, '.dream-state.json'), '{}');
  fs.writeFileSync(path.join(scriptsDir, '.hidden-dir', 'ignored.ts'), 'export const x = 1;');
  fs.writeFileSync(path.join(scriptsDir, 'real-script.ts'), 'export const ok = 1;');

  const sources = collectEntitySources(tmp);
  assert.deepEqual(sources, ['scripts/real-script.ts']);
});

test('a synthesis model may only propose values the wiki accepts', async () => {
  const { SYNTHESIS_CATEGORIES, SYNTHESIS_STATUSES, promptUnion } = await import('../modules/wiki/frontmatter.mjs');
  assert.deepEqual(SYNTHESIS_CATEGORIES.filter((value) => !ALLOWED_CATEGORIES.has(value)), []);
  assert.deepEqual(SYNTHESIS_STATUSES.filter((value) => !ALLOWED_STATUSES.has(value)), []);
  assert.equal(SYNTHESIS_CATEGORIES.includes('research'), false);
  assert.equal(promptUnion(SYNTHESIS_STATUSES), '"active" | "beta" | "archived"');
});
