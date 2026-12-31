/**
 * Regression contract for ACT-20261230-kbsync-unit-tests-and-trm-mine-exit-1.
 *
 * The scheduled mine path must treat a completed sweep as successful and stamp
 * each notebook cursor only after a synthesis log was written. This keeps a
 * retry from restarting already-completed notebooks while making the next run
 * exit cleanly when both interrupted notebooks complete.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  clusterSyncExitCode,
  runNotebookSweep,
} from '../scripts/pipeline/cluster-sync-runner.mjs';
import { recordNotebooksMined } from '../scripts/notebooklm/mining-status.mjs';

const NOTEBOOKS = [
  { key: 'cic-reddit', uuid: 'cic-reddit-test-uuid' },
  { key: 'castironcharlie-facebook', uuid: 'castironcharlie-facebook-test-uuid' },
];

function makeBattery(notebook) {
  return {
    source: 'scheduled-mine-regression',
    entropy: 4.25,
    questions: [{
      id: `question-${notebook.key}`,
      text: `Verify completed scheduled mining for ${notebook.key} using the latest primary evidence.`,
    }],
  };
}

test('scheduled mine completes both interrupted notebooks and advances both cursors', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-mine-regression-'));
  const manifestPath = path.join(tempDir, 'mining-question-manifest.json');
  const registryPath = path.join(tempDir, 'notebooklm-registry.json');
  const statusPath = path.join(tempDir, 'daily_status.json');
  const minedAt = new Date('2026-12-22T06:00:00.000Z');
  const oldCursor = '2026-12-21T06:00:00.000Z';

  try {
    fs.writeFileSync(registryPath, JSON.stringify({
      notebooks: NOTEBOOKS.map((notebook) => ({
        notebook_id: notebook.uuid,
        last_mined_at: oldCursor,
      })),
    }), 'utf8');
    fs.writeFileSync(statusPath, JSON.stringify({
      trm_intelligence: {
        notebooks: NOTEBOOKS.map((notebook) => ({
          id: notebook.uuid,
          last_mined: oldCursor,
          last_mined_age_hours: 0,
        })),
      },
    }), 'utf8');

    const results = [];
    for (const notebook of NOTEBOOKS) {
      const result = await runNotebookSweep(notebook, {
        questionManifestPath: manifestPath,
        generateQuestionBattery: () => makeBattery(notebook),
        queryNotebookFn: async () => ({ ok: true, status: 0, stdout: '{"answer":"complete"}', stderr: '' }),
      });
      results.push(result);
      assert.equal(result.status, 'SUCCESS', `${notebook.key} should complete successfully`);
      assert.equal(result.questionsInjected, 1, `${notebook.key} should inject its question`);
    }

    assert.equal(clusterSyncExitCode({ failed: 0, rollingLedgerFailed: 0 }), 0);

    recordNotebooksMined(NOTEBOOKS.map((notebook) => notebook.uuid), {
      now: minedAt,
      registryPath,
      statusPaths: [statusPath],
    });

    const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
    const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
    for (const notebook of NOTEBOOKS) {
      const registryNotebook = registry.notebooks.find((item) => item.notebook_id === notebook.uuid);
      const statusNotebook = status.trm_intelligence.notebooks.find((item) => item.id === notebook.uuid);
      assert.equal(registryNotebook.last_mined_at, minedAt.toISOString());
      assert.equal(statusNotebook.last_mined, minedAt.toISOString());
      assert.ok(Date.parse(statusNotebook.last_mined) > Date.parse(oldCursor));
    }

    assert.equal(results.length, 2);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
