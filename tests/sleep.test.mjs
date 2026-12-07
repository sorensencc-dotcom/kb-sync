import test from 'node:test';
import assert from 'node:assert/strict';
import { sleepSync } from '../core/sleep.mjs';

test('sleepSync blocks at least ~40ms when asked for 50ms', () => {
  const start = Date.now();
  sleepSync(50);
  const elapsed = Date.now() - start;
  assert.ok(elapsed >= 40);
});

test('sleepSync does not call Atomics.wait for 0 and negative values', () => {
  const originalWait = Atomics.wait;
  let calls = 0;
  Atomics.wait = () => {
    calls += 1;
  };
  try {
    sleepSync(0);
    sleepSync(-1);
    assert.equal(calls, 0);
  } finally {
    Atomics.wait = originalWait;
  }
});
