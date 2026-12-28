import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  checkYamlFiles,
  checkJsonFiles,
  checkPackageScriptTargets,
  checkTaskWrapperInvariants,
  lintRepoSyntax,
} from '../scripts/lint-repo-syntax.mjs';

function makeTmpRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-syntax-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

test('checkYamlFiles flags broken YAML and accepts valid YAML', () => {
  const dir = makeTmpRepo({
    'good.yml': 'name: Test\non: [push]\n',
    'bad.yml': 'jobs:\n  build:\n    steps: [\n',
  });
  try {
    const errors = checkYamlFiles(dir, ['good.yml', 'bad.yml']);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /bad\.yml/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkJsonFiles flags malformed JSON and accepts valid JSON', () => {
  const dir = makeTmpRepo({
    'good.json': '{"ok":true}\n',
    'bad.json': '{"ok": }\n',
  });
  try {
    const errors = checkJsonFiles(dir, ['good.json', 'bad.json']);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /bad\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkPackageScriptTargets flags missing local script paths and ignores sibling-repo ../ paths', () => {
  const dir = makeTmpRepo({
    'scripts/exists.mjs': 'console.log(1);\n',
    'package.json': JSON.stringify({
      scripts: {
        ok: 'node scripts/exists.mjs',
        sibling: 'node ../CIC-GOVERNANCE/scripts/validate.mjs',
        missing: 'node scripts/does-not-exist.mjs',
        missingBash: 'bash modules/missing.sh',
      },
    }),
  });
  try {
    const errors = checkPackageScriptTargets(dir);
    assert.equal(errors.length, 2);
    assert.match(errors.join('\n'), /does-not-exist\.mjs/);
    assert.match(errors.join('\n'), /modules\/missing\.sh/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkTaskWrapperInvariants flags scheduled wrappers missing try/catch or CmdletBinding', () => {
  const dir = makeTmpRepo({
    'scripts/schedule-task-wrapper-Good.ps1': '[CmdletBinding()]\nparam()\ntry { exit 0 } catch { exit 1 }\n',
    'scripts/schedule-task-wrapper-Bad.ps1': 'Write-Host "no guard"\n',
  });
  try {
    const errors = checkTaskWrapperInvariants(dir, [
      'scripts/schedule-task-wrapper-Good.ps1',
      'scripts/schedule-task-wrapper-Bad.ps1',
    ]);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /schedule-task-wrapper-Bad\.ps1/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('live repo passes lintRepoSyntax', () => {
  const errors = lintRepoSyntax(path.resolve(import.meta.dirname, '..'));
  assert.deepEqual(errors, []);
});
