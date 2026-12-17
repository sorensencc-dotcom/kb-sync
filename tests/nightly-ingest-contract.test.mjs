import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  NIGHTLY_INGEST_CONTRACT_PATH,
  loadRuntimeContract,
  validateRuntimeStatusPayload,
} from '../scripts/pipeline/cluster-sync-runner.mjs';

test('loadRuntimeContract: loads and validates locked v1.0.0 nightly ingest contract', () => {
  const contract = loadRuntimeContract(NIGHTLY_INGEST_CONTRACT_PATH);
  assert.equal(contract.contractVersion, '1.0.0');
  assert.equal(contract.exitCodes['0'], 'SUCCESS');
  assert.equal(contract.exitCodes['2'], 'CONTRACT_VIOLATION');
  assert.ok(contract.requiredStatusFields.includes('results'));
});

test('loadRuntimeContract: throws CONTRACT_VIOLATION on missing or drifted contract', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-contract-'));
  try {
    const missingPath = path.join(tmpDir, 'missing.json');
    assert.throws(() => loadRuntimeContract(missingPath), /CONTRACT_VIOLATION/);

    const badVersionPath = path.join(tmpDir, 'bad-version.json');
    fs.writeFileSync(badVersionPath, JSON.stringify({ contractVersion: '9.9.9' }), 'utf8');
    assert.throws(() => loadRuntimeContract(badVersionPath), /CONTRACT_VIOLATION/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validateRuntimeStatusPayload: enforces requiredStatusFields', () => {
  const contract = loadRuntimeContract();
  const valid = {
    contractVersion: contract.contractVersion,
    target: 'cluster_sync_ops',
    timestamp: new Date().toISOString(),
    mode: 'ops',
    total: 1,
    succeeded: 1,
    failed: 0,
    results: [],
  };
  assert.equal(validateRuntimeStatusPayload(valid, contract), true);

  const { results: _omitted, ...invalid } = valid;
  assert.throws(() => validateRuntimeStatusPayload(invalid, contract), /CONTRACT_VIOLATION.*results/);
});
