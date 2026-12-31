import test from 'node:test';
import assert from 'node:assert/strict';
import { checkQuarantine, planTests, selectChangedTests } from '../scripts/run-tests.mjs';

const contents = {
  'tests/new.test.mjs': "import test from 'node:test';",
  'tests/typed.test.ts': "import test from 'node:test';",
  'tests/spec.test.ts': "import { it } from 'vitest';",
  'tests/globals.test.ts': "describe('x', () => {});",
  'tests/script-verification.ts': "import assert from 'node:assert';",
  'tests/shell.test.sh': '#!/usr/bin/env bash',
  'tests/modules/test-ingest.sh': '#!/usr/bin/env bash',
  'tests/pester.test.ps1': "Write-Host 'ok'",
  'tests/named.test.mjs': "import test from 'node:test';",
  'tests/helper.mjs': '',
};
const plan = (options = {}) => planTests({
  files: Object.keys(contents),
  readFile: (file) => contents[file],
  commands: 'node --test tests/named.test.mjs',
  quarantine: {},
  ...options,
});

test('runs every test file no other CI command names, with the runner it was written for', () => {
  assert.deepEqual(plan(), {
    node: ['tests/new.test.mjs', 'tests/typed.test.ts', 'tests/script-verification.ts'],
    vitest: ['tests/spec.test.ts', 'tests/globals.test.ts'],
    bash: ['tests/shell.test.sh', 'tests/modules/test-ingest.sh'],
    pwsh: ['tests/pester.test.ps1'],
  });
});

test('skips quarantined and Windows-only files, and runs only the latter with windowsOnly', () => {
  const quarantine = { quarantined: { 'tests/new.test.mjs': 'why' }, windowsOnly: { 'tests/pester.test.ps1': 'why' } };
  assert.ok(!plan({ quarantine }).node.includes('tests/new.test.mjs'));
  assert.deepEqual(plan({ quarantine }).pwsh, []);
  assert.deepEqual(plan({ quarantine, windowsOnly: true }), { node: [], vitest: [], bash: [], pwsh: ['tests/pester.test.ps1'] });
});

test('quarantine: rejects an entry without a reason or without a file', () => {
  const problems = checkQuarantine({ quarantined: { 'tests/new.test.mjs': ' ' }, windowsOnly: { 'tests/gone.test.mjs': 'why' } }, Object.keys(contents));
  assert.equal(problems.length, 2);
  assert.match(problems[0], /new\.test\.mjs.*reason/);
  assert.match(problems[1], /gone\.test\.mjs.*does not exist/);
});

test('selectChangedTests: selects direct edits and transitive local import consumers', () => {
  const files = {
    'modules/a/leaf.mjs': 'export const leaf = 1;',
    'modules/a/mid.mjs': "import { leaf } from './leaf.mjs'; export const mid = leaf;",
    'tests/a.test.mjs': "import { mid } from '../modules/a/mid.mjs';",
    'tests/unrelated.test.mjs': "import test from 'node:test';",
  };
  const basePlan = { node: ['tests/a.test.mjs', 'tests/unrelated.test.mjs'], vitest: [], bash: [], pwsh: [] };
  const result = selectChangedTests({
    plan: basePlan,
    changedFiles: ['modules/a/leaf.mjs'],
    readFile: (file) => files[file] ?? '',
  });
  assert.equal(result.mode, 'changed');
  assert.deepEqual(result.plan.node, ['tests/a.test.mjs']);
  assert.equal(result.selected, 1);
  assert.equal(result.total, 2);
});

test('selectChangedTests: falls back to full plan on global inputs or missing diff', () => {
  const basePlan = { node: ['tests/a.test.mjs', 'tests/b.test.mjs'], vitest: [], bash: [], pwsh: [] };
  const onConfig = selectChangedTests({
    plan: basePlan,
    changedFiles: ['configs/notebooklm.yaml'],
    readFile: () => '',
  });
  assert.equal(onConfig.mode, 'full');
  assert.equal(onConfig.selected, 2);
  assert.match(onConfig.reason, /global-input:configs\/notebooklm\.yaml/);

  const onMissingDiff = selectChangedTests({
    plan: basePlan,
    changedFiles: null,
    readFile: () => '',
  });
  assert.equal(onMissingDiff.mode, 'full');
  assert.equal(onMissingDiff.reason, 'diff-unavailable');
});
