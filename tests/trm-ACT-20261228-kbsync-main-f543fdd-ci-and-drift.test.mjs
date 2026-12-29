/**
 * Regression coverage for ACT-20261228-kbsync-main-f543fdd-ci-and-drift.
 *
 * This test keeps the three CI contracts executable: discovered tests must
 * include this file, policy checks must reject stale drift telemetry, and the
 * race/shell job must retain its Bash-backed commands.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const workflowPath = path.join(root, '.github', 'workflows', 'test-suite.yml');
const statusPath = path.join(root, 'modules', 'wiki', 'daily_status.json');
const driftPath = path.join(root, '.drift-report.json');

test('Full Test Suite keeps discovered, policy, and Bash-backed jobs wired', () => {
  const workflow = fs.readFileSync(workflowPath, 'utf8');

  assert.match(workflow, /discovered-tests:\r?\n    name: Discovered Tests/);
  assert.match(workflow, /run: npm run test:discovered/);
  assert.match(workflow, /lint-and-invariants:\r?\n    name: Lint, Invariants & Policy/);
  assert.match(workflow, /run: npm run lint:invariants/);
  assert.match(workflow, /races-and-shell-tests:\r?\n    name: Races & Shell Tests \(Bash coverage required\)/);
  assert.match(workflow, /races-and-shell-tests:[\s\S]*?runs-on: ubuntu-latest[\s\S]*?shell: bash/);
  assert.match(workflow, /REQUIRE_BASH_COVERAGE: "true"/);
  assert.match(workflow, /Run race condition tests \(serial concurrency=1\)[\s\S]*?npm run test:races/);
  assert.match(workflow, /Run shell-backed verification suites[\s\S]*?npm run test:core[\s\S]*?npm run test:obsidian[\s\S]*?npm run test:incremental[\s\S]*?npm run test:notebooklm/);
});

test('daily status and drift telemetry agree on a clean wiki', () => {
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  const kb = status.kb_sync;

  assert.equal(kb.drift_status, 'NO_DRIFT');
  assert.equal(kb.drift_stale_pages, 0);
  assert.deepEqual(kb.drifted_files ?? [], []);

  // .drift-report.json is gitignored runtime state; verify schema and clean-state agreement when present.
  if (fs.existsSync(driftPath)) {
    const report = JSON.parse(fs.readFileSync(driftPath, 'utf8'));
    assert.equal(typeof report.status, 'string');
    assert.ok(Array.isArray(report.drifted_sources ?? []));
    if (report.status === 'NO_DRIFT') {
      assert.deepEqual(report.drifted_sources ?? [], []);
      assert.equal(report.summary?.stale_pages_count ?? 0, 0);
    }
  }
});

test('retro audit freshness is recorded as a passing check', () => {
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  const audit = status.automation_logs?.retro_audit;

  assert.ok(audit && typeof audit === 'object');
  assert.equal(audit.status, 'PASS');
  assert.equal(audit.alerts?.length ?? 0, 0);
  assert.match(audit.latest, /^retro-audit-/);
  assert.ok(Number.isFinite(audit.age_hours));
  assert.ok(audit.age_hours <= 24);
});
