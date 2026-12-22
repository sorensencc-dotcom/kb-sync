import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkRuntimeStateStaging } from '../scripts/lint-invariants.mjs';

describe('checkRuntimeStateStaging', () => {
  it('blocks staged runtime-state files on add or modify', () => {
    const diff = [
      'A\t.nightly-dag-state.json',
      'M\t_status-feed/chat_injection_audit.json',
      'A\tsubdir/.nlm.lock',
      'M\tobject/nested/.sync-status.json',
      'A\tobject/drift-triage-report.json',
      'M\tobsidian/vault/wiki/kb-sync/wiki/.Catalog.md',
      'A\twiki/kb-sync/wiki/.Catalog.md',
      'M\twiki/kb-sync/wiki/.SyncStatus.md',
    ].join('\n');

    const violations = checkRuntimeStateStaging(diff);
    assert.equal(violations.length, 8);
    assert.ok(violations.every((v) => v.rule === 'no-staged-runtime-state'));
  });

  it('allows deletions (untracking) and normal source/test files', () => {
    const diff = [
      'D\t_status-feed/chat_injection_audit.json',
      'D\tobsidian/vault/wiki/kb-sync/wiki/.Catalog.md',
      'D\twiki/kb-sync/wiki/.Catalog.md',
      'D\twiki/kb-sync/wiki/.SyncStatus.md',
      'M\twiki/kb-sync/wiki/Architecture.md',
      'M\tscripts/lint-invariants.mjs',
      'A\ttests/lint-invariants-runtime-state.test.mjs',
    ].join('\n');

    const violations = checkRuntimeStateStaging(diff);
    assert.equal(violations.length, 0);
  });

  it('checks the destination of a staged rename or copy', () => {
    const diff = [
      'R100\tnotes/a.json\t.sync-status.json',
      'R087\tsrc/report.json\t_status-feed/daily.json',
      'C100\tsrc/x.json\t.pipeline-state.json',
      'R100\t.sync-status.json\tnotes/sync-status-archive.json',
    ].join('\n');

    const violations = checkRuntimeStateStaging(diff);
    assert.deepEqual(
      violations.map((v) => v.file),
      ['.sync-status.json', '_status-feed/daily.json', '.pipeline-state.json'],
    );
  });

  it('blocks generated reports, autoheal backups and interrupted atomic-write temp files', () => {
    const diff = [
      'A\t.performance-report.json',
      'A\t.coverage-report.json',
      'A\t.cross-repo-drift-report.json',
      'A\t.nlm-quarantine.json',
      'A\t.autoheal-backups/run-1/manifest.json',
      'A\tobsidian/vault/.autoheal-backups/run-1/Page.md',
      'A\t.sync-status.json.tmp-4242-0b1c2d3e',
      'A\tsub/drift-triage-report.json.tmp-1-abc',
    ].join('\n');

    const violations = checkRuntimeStateStaging(diff);
    assert.equal(violations.length, 8);
  });

  it('keeps paths with spaces intact', () => {
    const violations = checkRuntimeStateStaging('A\tCIC/Rewrite Labs/.sync-status.json');
    assert.deepEqual(violations.map((v) => v.file), ['CIC/Rewrite Labs/.sync-status.json']);
  });
});
