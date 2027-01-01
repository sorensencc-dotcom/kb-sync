import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanAndSanitizeText } from '../modules/compactor/secret-pii-sanitizer.mjs';

// Built from parts so secret scanners don't flag the fixtures.
const FAKE_AWS = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
const FAKE_PAT = ['ghp', 'a'.repeat(36)].join('_');

test('redacts the whole AWS access key id, not just its AKIA/ASIA prefix', () => {
  for (const key of [FAKE_AWS, FAKE_AWS.replace('AKIA', 'ASIA')]) {
    const { sanitizedText, categories } = scanAndSanitizeText(`key ${key} here`);
    assert.equal(sanitizedText, 'key [REDACTED_SECRET:AWS Access Key ID] here');
    assert.equal(categories['AWS Access Key ID'], 1);
  }
});

test('redacts capture-less secrets found after offset 0 (match offset is not a capture group)', () => {
  const { sanitizedText } = scanAndSanitizeText(`token is ${FAKE_PAT} ok`);
  assert.equal(sanitizedText, 'token is [REDACTED_SECRET:GitHub Personal Access Token] ok');
});

test('generic secret variables keep the key name and redact only the value', () => {
  const value = 'x'.repeat(20);
  const { sanitizedText } = scanAndSanitizeText(`password=${value}`);
  assert.equal(sanitizedText, 'password=[REDACTED_SECRET:Generic Secret Variable]');
});
