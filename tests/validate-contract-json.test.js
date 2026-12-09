import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const VALIDATOR_SCRIPT = path.resolve('modules/wiki/validate-contract.mjs');

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-val-test-'));
}

function removeTempDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {}
}

function runValidatorJson(targetDir) {
  try {
    const stdout = execSync(`node "${VALIDATOR_SCRIPT}" --json "${targetDir}"`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });
    return { status: 0, json: JSON.parse(stdout), stdout };
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : '';
    let json = null;
    try {
      json = JSON.parse(stdout);
    } catch {}
    return { status: err.status || 1, json, stdout, stderr: err.stderr ? err.stderr.toString() : '' };
  }
}

test('validate-contract --json mode outputs valid JSON on passing directory', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  // Create a valid markdown note
  const validNotePath = path.join(tmpDir, 'valid-note.md');
  const validContent = `---
title: "Valid Note Title"
category: "wiki"
status: "active"
---
# Valid Note
[[kb-sync/daemons/manifest]]
`;
  fs.writeFileSync(validNotePath, validContent, 'utf8');

  const res = runValidatorJson(tmpDir);
  assert.equal(res.status, 0, 'Exit code should be 0');
  assert.notEqual(res.json, null, 'stdout should be valid JSON');
  assert.equal(res.json.schema_version, '1.0');
  assert.equal(res.json.validator_version, '1.1.0');
  assert.equal(res.json.exit_code, 0);
  assert.equal(res.json.scanned_count, 1);
  assert.equal(res.json.passed_count, 1);
  assert.equal(res.json.failed_count, 0);
  assert.deepEqual(res.json.warnings, []);
  assert.deepEqual(res.json.errors, []);
});

test('validate-contract default target ignores other projects in the shared vault', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  const ownWiki = path.join(tmpDir, 'obsidian', 'vault', 'wiki', 'kb-sync', 'wiki');
  const otherProject = path.join(tmpDir, 'obsidian', 'vault', 'wiki', 'CIC', 'Rewrite Labs');
  fs.mkdirSync(ownWiki, { recursive: true });
  fs.mkdirSync(otherProject, { recursive: true });
  fs.writeFileSync(path.join(ownWiki, 'valid.md'), '---\ntitle: "Valid"\ncategory: "wiki"\nstatus: "active"\n---\n', 'utf8');
  fs.writeFileSync(path.join(otherProject, 'legacy.md'), '# Outside this repository\n', 'utf8');

  const stdout = execSync(`node "${VALIDATOR_SCRIPT}" --json`, {
    cwd: tmpDir,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe']
  });
  const result = JSON.parse(stdout);
  assert.equal(result.exit_code, 0);
  assert.equal(result.scanned_count, 1);
});

test('validate-contract --json mode reports rule_ids on failing directory', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  // 1. Missing frontmatter schema
  fs.writeFileSync(path.join(tmpDir, 'no-fm.md'), '# No Frontmatter\n', 'utf8');

  // 2. Missing mandatory key
  fs.writeFileSync(path.join(tmpDir, 'missing-key.md'), '---\ntitle: "Missing Key"\n---\n', 'utf8');

  // 3. Category enum invalid
  fs.writeFileSync(path.join(tmpDir, 'bad-cat.md'), '---\ntitle: "Bad Cat"\ncategory: "invalid_category"\nstatus: "active"\n---\n', 'utf8');

  // 4. Status enum invalid
  fs.writeFileSync(path.join(tmpDir, 'bad-status.md'), '---\ntitle: "Bad Status"\ncategory: "wiki"\nstatus: "invalid_status"\n---\n', 'utf8');

  // 5. Doc ID collision (create subdirectories with duplicate basenames)
  const subA = path.join(tmpDir, 'subA');
  const subB = path.join(tmpDir, 'subB');
  fs.mkdirSync(subA);
  fs.mkdirSync(subB);
  fs.writeFileSync(path.join(subA, 'duplicate-name.md'), '---\ntitle: "Dup A"\ncategory: "wiki"\nstatus: "active"\n---\n', 'utf8');
  fs.writeFileSync(path.join(subB, 'duplicate-name.md'), '---\ntitle: "Dup B"\ncategory: "wiki"\nstatus: "active"\n---\n', 'utf8');

  const res = runValidatorJson(tmpDir);
  assert.equal(res.status, 1, 'Exit code should be 1');
  assert.notEqual(res.json, null, 'stdout should be valid JSON even on failure');
  assert.equal(res.json.schema_version, '1.0');
  assert.equal(res.json.validator_version, '1.1.0');
  assert.equal(res.json.exit_code, 1);
  assert.equal(res.json.scanned_count, 6);
  assert.ok(res.json.errors.length >= 5, 'Should have multiple validation errors');

  const ruleIds = res.json.errors.map(e => e.rule_id);
  assert.ok(ruleIds.includes('FRONTMATTER_SCHEMA_MISSING'), 'Should contain FRONTMATTER_SCHEMA_MISSING');
  assert.ok(ruleIds.includes('MANDATORY_KEY_MISSING'), 'Should contain MANDATORY_KEY_MISSING');
  assert.ok(ruleIds.includes('CATEGORY_ENUM_INVALID'), 'Should contain CATEGORY_ENUM_INVALID');
  assert.ok(ruleIds.includes('STATUS_ENUM_INVALID'), 'Should contain STATUS_ENUM_INVALID');
  assert.ok(ruleIds.includes('DOC_ID_COLLISION'), 'Should contain DOC_ID_COLLISION');
  const statusError = res.json.errors.find(e => e.rule_id === 'STATUS_ENUM_INVALID' && e.file === 'bad-status.md');
  assert.ok(statusError, 'Status error should name offending note');
  assert.match(statusError.message, /invalid_status/);
  assert.doesNotMatch(statusError.message, /Value: undefined/);
});

test('validate-contract exempts bare GitHub Wiki nav partials from the frontmatter check', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  // Mirrors the shared-vault layout the synthesizer's transaction workspace validates.
  const mirrored = path.join(tmpDir, 'CIC', 'Rewrite Labs');
  fs.mkdirSync(mirrored, { recursive: true });
  fs.writeFileSync(path.join(mirrored, '_Footer.md'), '***\n*Rewrite Labs Documentation Wiki*\n', 'utf8');
  fs.writeFileSync(path.join(mirrored, '_Sidebar.md'), '* [[Home]]\n', 'utf8');
  fs.writeFileSync(path.join(tmpDir, 'valid.md'), '---\ntitle: "Valid"\ncategory: "wiki"\nstatus: "active"\n---\n', 'utf8');

  const res = runValidatorJson(tmpDir);
  assert.equal(res.status, 0, `Exit code should be 0, errors: ${JSON.stringify(res.json && res.json.errors)}`);
  assert.equal(res.json.scanned_count, 3);
  assert.deepEqual(res.json.errors, []);
});

test('validate-contract still requires frontmatter on ordinary pages next to nav partials', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  const mirrored = path.join(tmpDir, 'CIC', 'Rewrite Labs');
  const other = path.join(tmpDir, 'kb-sync', 'wiki');
  fs.mkdirSync(mirrored, { recursive: true });
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(mirrored, '_Footer.md'), '***\n*Footer*\n', 'utf8');
  fs.writeFileSync(path.join(mirrored, 'Footer-notes.md'), '# No frontmatter\n', 'utf8');
  // Only the exact names count, and only inside the mirrored GitHub Wiki tree under CIC/.
  fs.writeFileSync(path.join(mirrored, '_footer-draft.md'), '# Not a partial\n', 'utf8');
  fs.writeFileSync(path.join(other, '_Footer.md'), '# Outside CIC\n', 'utf8');

  const res = runValidatorJson(tmpDir);
  assert.equal(res.status, 1);
  const missing = res.json.errors
    .filter(e => e.rule_id === 'FRONTMATTER_SCHEMA_MISSING')
    .map(e => e.file.replace(/\\/g, '/'))
    .sort();
  assert.deepEqual(missing, ['CIC/Rewrite Labs/Footer-notes.md', 'CIC/Rewrite Labs/_footer-draft.md', 'kb-sync/wiki/_Footer.md']);
});

test('validate-contract rejects an empty GitHub Wiki nav partial', (t) => {
  const tmpDir = createTempDir();
  t.after(() => removeTempDir(tmpDir));

  const mirrored = path.join(tmpDir, 'CIC', 'Rewrite Labs');
  fs.mkdirSync(mirrored, { recursive: true });
  fs.writeFileSync(path.join(mirrored, '_Sidebar.md'), '  \n', 'utf8');

  const res = runValidatorJson(tmpDir);
  assert.equal(res.status, 1);
  const empty = res.json.errors.filter(e => e.rule_id === 'NAV_PARTIAL_EMPTY').map(e => e.file.replace(/\\/g, '/'));
  assert.deepEqual(empty, ['CIC/Rewrite Labs/_Sidebar.md']);
});
