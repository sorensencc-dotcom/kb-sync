import test from 'node:test';
import assert from 'node:assert/strict';
import { sleepSync } from '../core/sleep.mjs';

test('sleepSync blocks at least ~40ms when asked for 50ms', () => {
  const start = Date.now();
  sleepSync(50);
  const elapsed = Date.now() - start;
  assert.ok(elapsed >= 40);
});

test('sleepSync returns immediately for 0 and negative values', () => {
  const start = Date.now();
  sleepSync(0);
  sleepSync(-1);
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 20);
});
