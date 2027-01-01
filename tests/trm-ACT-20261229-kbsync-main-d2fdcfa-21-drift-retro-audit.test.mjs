/**
 * Regression contract for ACT-20261229-kbsync-main-d2fdcfa-21-drift-retro-audit.
 *
 * The discovered-test failure was a scaffold assertion. These checks keep the
 * three repaired contracts executable: CI wiring, clean drift telemetry, and
 * the daily retro-audit schedule/log path.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Discovered Tests remains wired alongside the required CI jobs', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'test-suite.yml'), 'utf8');

  assert.match(workflow, /discovered-tests:\r?\n    name: Discovered Tests/);
  assert.match(workflow, /run: npm run test:discovered/);
  assert.match(workflow, /lint-and-invariants:\r?\n    name: Lint, Invariants & Policy/);
  assert.match(workflow, /races-and-shell-tests:\r?\n    name: Races & Shell Tests \(Bash coverage required\)/);
  assert.match(workflow, /windows-tests:\r?\n    name: Windows-only Tests/);
});

test('daily status reports the reconciled wiki as clean', () => {
  const status = JSON.parse(fs.readFileSync(path.join(root, 'modules', 'wiki', 'daily_status.json'), 'utf8'));
  const kb = status.kb_sync;

  assert.ok(kb && typeof kb === 'object');
  assert.ok(kb.drift_status === 'CLEAN' || kb.drift_status === 'NO_DRIFT', kb.drift_status);
  assert.equal(kb.drift_stale_pages, 0);
  assert.deepEqual(kb.drifted_files ?? [], []);
});

test('retro audit has a 24-hour schedule and writes the expected log name', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'retro-audit.yml'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'scripts', 'retro-audit.mjs'), 'utf8');

  assert.match(workflow, /cron:\s*['"]0 0 \* \* \*['"]/);
  assert.match(workflow, /run: node scripts\/retro-audit\.mjs/);
  assert.match(script, /retro-audit-\$\{stamp\}\.log/);
  assert.match(script, /newest_age_hours=/);
});
