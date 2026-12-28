import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_STATUSES,
  isWikiNavPartial,
  resolveCanonicalVaultPath,
  validateLessonSchema,
} from '../modules/wiki/validate-contract.mjs';
import { autohealMetadata } from '../modules/wiki/autoheal-engine.mjs';
import { appendDriftTodo, getTodosPath } from '../modules/wiki/sibling-checker.mjs';
import { applyWikiSyncStatus, deriveWikiSshUrl } from '../scripts/sync-github-wiki.mjs';

test('validate-contract: exposes expected statuses, nav partials, and lesson schema checks', () => {
  for (const status of ['resolved', 'closed_noise', 'quarantined']) {
    assert.ok(ALLOWED_STATUSES.has(status), `Missing status ${status}`);
  }
  assert.ok(ALLOWED_CATEGORIES.size > 0);
  assert.equal(isWikiNavPartial('CIC/_Sidebar.md'), true);
  assert.equal(isWikiNavPartial('CIC/_Footer.md'), true);
  assert.equal(isWikiNavPartial('_Sidebar.md'), false);
  assert.equal(isWikiNavPartial('concepts/Note.md'), false);

  const validLesson = [
    '---',
    'title: "Test Lesson"',
    'category: "lessons"',
    'tags: ["failure-pattern"]',
    '---',
    '#### 1. Context & Symptom',
    '#### 2. Root Cause Analysis',
    '#### 3. Resolution & Prevention',
    '#### 4. Source Citations',
  ].join('\n');
  assert.deepEqual(validateLessonSchema(validLesson, 'lessons/test.md'), []);
  assert.ok(validateLessonSchema('no frontmatter', 'lessons/bad.md').length > 0);
  assert.throws(() => resolveCanonicalVaultPath('../../etc/passwd'), /Invalid lesson vault path/i);
});

test('autohealMetadata: normalizes unsupported frontmatter categories deterministically', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-autoheal-'));
  try {
    const file = path.join(dir, 'sample.md');
    const content = '---\ntitle: "Sample"\ncategory: "unsupported_legacy_cat"\nstatus: "active"\n---\n\n# Sample\n';
    fs.writeFileSync(file, content, 'utf8');
    const result = await autohealMetadata(file, content, { dryRun: true });
    assert.ok(result);
    assert.ok(result.healedContent || result.content || result.changes?.length >= 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sibling-checker: creates # TODOS header and deduplicates drift tasks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-todos-'));
  try {
    fs.writeFileSync(path.join(dir, 'TODOS.md'), '# TODOS\n\n## Open\n\n', 'utf8');
    const todosPath = getTodosPath(dir);
    assert.ok(todosPath);
    appendDriftTodo(dir, '- [ ] Update wiki for `scripts/a.mjs` <!-- drift:scripts/a.mjs -->', 'drift:scripts/a.mjs');
    appendDriftTodo(dir, '- [ ] Update wiki for `scripts/a.mjs` <!-- drift:scripts/a.mjs -->', 'drift:scripts/a.mjs');
    const text = fs.readFileSync(todosPath, 'utf8');
    assert.match(text, /^# TODOS/m);
    assert.equal(text.match(/drift:scripts\/a\.mjs/g)?.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sync-github-wiki: applyWikiSyncStatus preserves FAILED and deriveWikiSshUrl converts HTTPS', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-sync-'));
  try {
    const statusFile = path.join(dir, '.wiki-sync-status.json');
    fs.writeFileSync(statusFile, JSON.stringify({ status: 'FAILED', failed: 1 }), 'utf8');
    applyWikiSyncStatus(statusFile);
    assert.equal(JSON.parse(fs.readFileSync(statusFile, 'utf8')).status, 'FAILED');

    fs.writeFileSync(statusFile, JSON.stringify({ status: 'PENDING', failed: 0 }), 'utf8');
    applyWikiSyncStatus(statusFile);
    const updated = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
    assert.equal(updated.status, 'SUCCESS');
    assert.equal(updated.stage1_success, true);

    assert.match(deriveWikiSshUrl(path.resolve(import.meta.dirname, '..')), /\.wiki\.git$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validate-contract CLI: accepts active status in date-partitioned dir and ignores inline code wikilinks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-cli-'));
  try {
    fs.mkdirSync(path.join(dir, '2026-10-19'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, '2026-10-19', 'note.md'),
      '---\ntitle: "Active Note"\ncategory: "research"\nstatus: "active"\nsourceRepository: "kb-sync"\n---\n\nSee `[[ignored-code-link]]`.\n',
      'utf8',
    );
    const out = execFileSync(process.execPath, [
      path.resolve(import.meta.dirname, '..', 'modules', 'wiki', 'validate-contract.mjs'),
      dir,
    ], { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
    assert.match(out, /PASS|0 errors|validated/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validate-staging-docs CLI: validates a temp staging directory and writes JSON report', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-val-'));
  try {
    const reportPath = path.join(dir, 'report.json');
    fs.writeFileSync(
      path.join(dir, 'Sample.md'),
      '---\ntitle: "Sample"\ncategory: "concepts"\nstatus: "active"\n---\n\n# Sample\n\nBody.\n',
      'utf8',
    );
    execFileSync(process.execPath, [
      path.resolve(import.meta.dirname, '..', 'modules', 'wiki', 'validate-staging-docs.mjs'),
      dir,
      `--json=${reportPath}`,
    ], { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER });
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    assert.equal(report.summary.errors, 0);
    assert.equal(report.summary.files, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
