import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jsYaml from 'js-yaml';
import {
  validateVaultConfig,
  validateDashboardTelemetry,
} from '../modules/wiki/validate-contract.mjs';

test('validateVaultConfig: passes on live configs/obsidian.yaml', () => {
  const raw = fs.readFileSync(new URL('../configs/obsidian.yaml', import.meta.url), 'utf8');
  const parsed = jsYaml.load(raw);
  const res = validateVaultConfig(parsed);
  assert.equal(res.valid, true, res.errors.join('; '));
});

test('validateVaultConfig: rejects missing vault_root and quarantines malformed payload', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-schema-test-'));
  try {
    const res = validateVaultConfig({ staging_dir: '_kb-sync-staging', wiki_dir: 'wiki', lessons_dir: 'lessons', autoheal_mode: 'invalid' }, { quarantineDir: tmpDir });
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('vault_root')));
    assert.ok(res.errors.some((e) => e.includes('autoheal_mode')));
    assert.equal(fs.readdirSync(tmpDir).length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validateDashboardTelemetry: passes on live modules/wiki/daily_status.json', () => {
  const raw = fs.readFileSync(new URL('../modules/wiki/daily_status.json', import.meta.url), 'utf8');
  const parsed = JSON.parse(raw);
  const res = validateDashboardTelemetry(parsed);
  assert.equal(res.valid, true, res.errors.join('; '));
});

test('validateDashboardTelemetry: quarantines malformed telemetry payloads', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-schema-test-'));
  try {
    const res = validateDashboardTelemetry({ generated_at: 'not-a-date' }, { quarantineDir: tmpDir });
    assert.equal(res.valid, false);
    assert.ok(res.errors.length >= 4);
    assert.equal(fs.readdirSync(tmpDir).length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
