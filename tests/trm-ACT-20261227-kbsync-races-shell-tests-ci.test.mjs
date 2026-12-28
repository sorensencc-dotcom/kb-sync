import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const workflowPath = path.join(root, '.github', 'workflows', 'test-suite.yml');
const statusPath = path.join(root, 'modules', 'wiki', 'daily_status.json');

test('Races & Shell Tests requires Bash and runs the shell-backed suites', () => {
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  assert.match(workflow, /name: Full Test Suite/);
  assert.match(workflow, /pull_request:\r?\n    branches: \[main\]/);
  assert.match(workflow, /races-and-shell-tests:\r?\n    name: Races & Shell Tests \(Bash coverage required\)/);
  assert.match(workflow, /races-and-shell-tests:[\s\S]*?runs-on: ubuntu-latest[\s\S]*?defaults:\r?\n      run:\r?\n        shell: bash/);
  assert.match(workflow, /races-and-shell-tests:[\s\S]*?REQUIRE_BASH_COVERAGE: "true"/);
  assert.match(workflow, /races-and-shell-tests:[\s\S]*?Verify Bash is available[\s\S]*?command -v bash/);
  assert.match(workflow, /Run race condition tests \(serial concurrency=1\)[\s\S]*?npm run test:races/);
  assert.match(workflow, /Run shell-backed verification suites[\s\S]*?npm run test:core[\s\S]*?npm run test:obsidian[\s\S]*?npm run test:incremental[\s\S]*?npm run test:notebooklm/);
});

test('retro_audit telemetry proves the Dec 26/27 run is stale and needs manual review', () => {
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  const audit = status?.automation_logs?.retro_audit;
  assert.ok(audit, 'daily status must contain automation_logs.retro_audit telemetry');
  assert.equal(audit.latest, 'retro-audit-20261020.log');
  assert.match(audit.latest, /^retro-audit-\d{8}.log$/);
  const latestDate = audit.latest.match(/(\d{8})/)?.[1];
  assert.ok(latestDate && latestDate < '20261226', 'retro_audit latest run predates Dec 26');
  assert.equal(typeof audit.age_hours, 'number');
});
