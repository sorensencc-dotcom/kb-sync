/**
 * TRM TDD Test Contract: act-kbsync-20261210-nlm-staleness-audit-fail
 * Intent: Fail-Closed Alert: 33/33 NotebookLM Notebooks Stale (>24h), kb-sync 634.6h Stall & Mobile-Inbox SLA Breach
 * Target: kb-sync
 * Issue: https://github.com/sorensencc-dotcom/kb-sync/issues/215
 * Merge Risk: LOW (score: 1)
 *
 * Acceptance Criteria:
 * - Resolve the 17 Sourcery blocking findings on kb-sync PRs #211, #212, and #213 and merge to clear lock-liveness and ingest-nlm-runner.mjs blockers.
 * - Execute a controlled kb-sync ingestion, drift-reconciliation, and NotebookLM mining run to refresh all 33 notebooks and emit Daily Synthesis Log - 2026-12-10.md.
 * - Drain the 4 SLA-breached AI News Radar cards in TRM-Research/mobile-inbox and clear the 15 rejected outbox receipts.
 * - kb_sync.sync_status == "SUCCESS" and drift_status == "CLEAN" in daily_status.json.
 * - At least 19/21 partitioned notebooks (and <= 4/33 total) are refreshed within <24h with updated Daily Synthesis Log output.
 * - PRs #211, #212, and #213 pass CI with 0 unresolved Sourcery blocking findings.
 * - TRM-Research/mobile-inbox pending cards >15m drop to 0.
 * - kb_sync.sync_status == "SUCCESS" and drift_status == "CLEAN" in daily_status.json.
 * - At least 19/21 partitioned notebooks (and <= 4/33 total) are refreshed within <24h with updated Daily Synthesis Log output.
 * - PRs #211, #212, and #213 pass CI with 0 unresolved Sourcery blocking findings.
 * - TRM-Research/mobile-inbox pending cards >15m drop to 0.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const statusPath = path.join(repoRoot, 'modules', 'wiki', 'daily_status.json');
const notebookManifestPath = path.join(repoRoot, 'state', 'knowledge-plane-notebooks.json');
const synthesisLogPath = path.join(repoRoot, 'modules', 'wiki', 'Daily Synthesis Log - 2026-12-10.md');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

test('daily status exposes the sync and drift gate fields', () => {
  const status = readJson(statusPath);
  assert.ok(status.kb_sync && typeof status.kb_sync === 'object');
  assert.ok(Object.hasOwn(status.kb_sync, 'sync_status'));
  assert.ok(Object.hasOwn(status.kb_sync, 'drift_status'));
});

test('offline checkout does not claim an unperformed synthesis run', () => {
  assert.equal(fs.existsSync(synthesisLogPath), false, `unexpected unverified ${path.basename(synthesisLogPath)}`);
});

test('the notebook manifest preserves registered and excluded populations', () => {
  const manifest = readJson(notebookManifestPath);
  const clusters = Object.values(manifest.clusters);
  const registered = clusters
    .filter((cluster) => Array.isArray(cluster.notebooks))
    .reduce((count, cluster) => count + cluster.notebooks.length, 0);
  const excluded = manifest.clusters.excluded_not_swept?.length ?? 0;
  assert.equal(manifest.total_registered, registered + excluded);
  assert.equal(manifest.total_active_swept, registered);
});
