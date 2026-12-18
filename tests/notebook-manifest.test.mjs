import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isRetiredNotebook,
  manifestNotebooks,
  notebookPartition,
  retiredNotebookIds,
} from '../core/notebook-manifest.mjs';

test('manifestNotebooks flattens array clusters and notebooks-array clusters', () => {
  const manifest = {
    clusters: {
      array_cluster: [
        { key: 'alpha', uuid: 'AAA-111' },
        null,
        'skip-me',
        { key: 'beta', uuid: 'BBB-222', retired: true },
      ],
      object_cluster: {
        notebooks: [
          { key: 'gamma', uuid: 'CCC-333', sweep_status: 'EXCLUDED_RETIRED' },
          { key: 'delta', uuid: 'DDD-444' },
        ],
      },
      broken_string: 'nope',
      broken_object: { notebooks: 'not-an-array' },
      broken_null: null,
    },
  };

  const notebooks = manifestNotebooks(manifest);
  assert.deepEqual(notebooks.map((nb) => nb.key), ['alpha', 'beta', 'gamma', 'delta']);
  assert.deepEqual(notebooks.map((nb) => nb.cluster), [
    'array_cluster',
    'array_cluster',
    'object_cluster',
    'object_cluster',
  ]);
  assert.equal(notebooks[0].uuid, 'AAA-111');
});

test('retiredNotebookIds collects sweep_status and retired:true uuids, lowercased', () => {
  const manifest = {
    clusters: {
      mixed: {
        notebooks: [
          { uuid: 'AbC-DeF', sweep_status: 'EXCLUDED_RETIRED' },
          { uuid: '111-UPPER', retired: true },
          { uuid: 'active-1', sweep_status: 'SWEPT' },
          { retired: true },
          { sweep_status: 'EXCLUDED_RETIRED' },
        ],
      },
      bare: [
        { uuid: 'Bare-Id', retired: true },
      ],
      malformed: { note: 'ignored' },
    },
  };

  assert.equal(isRetiredNotebook(manifest.clusters.mixed.notebooks[0]), true);
  assert.equal(isRetiredNotebook(manifest.clusters.mixed.notebooks[1]), true);
  assert.equal(isRetiredNotebook(manifest.clusters.mixed.notebooks[2]), false);
  assert.equal(isRetiredNotebook(null), false);

  assert.deepEqual(
    [...retiredNotebookIds(manifest)].sort(),
    ['111-upper', 'abc-def', 'bare-id'],
  );
});

test('manifestNotebooks ignores a non-object manifest', () => {
  assert.deepEqual(manifestNotebooks(null), []);
  assert.deepEqual(manifestNotebooks('clusters'), []);
  assert.deepEqual(retiredNotebookIds(undefined), new Set());
});

test('notebookPartition returns trimmed partition or null', () => {
  assert.equal(notebookPartition({ partition: 'historical' }), 'historical');
  assert.equal(notebookPartition({ partition: '  ops  ' }), 'ops');
  assert.equal(notebookPartition({}), null);
  assert.equal(notebookPartition(null), null);
});
