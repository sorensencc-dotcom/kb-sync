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
});
