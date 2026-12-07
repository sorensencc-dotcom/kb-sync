import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { persistKeyToFileRegistry, keyRegistryPath } from '../watch-competitors-v2.mjs';

const MODULE_URL = new URL('../watch-competitors-v2.mjs', import.meta.url).href;
const WRITERS = 8;
const KEYS_PER_WRITER = 25;

function runWriter(queuePath, writer) {
  const script = `
    const { persistKeyToFileRegistry } = await import(${JSON.stringify(MODULE_URL)});
    for (let i = 0; i < ${KEYS_PER_WRITER}; i++) {
      persistKeyToFileRegistry({ keyId: 'w${writer}-k' + i, publicKeyPem: 'pem-${writer}-' + i }, ${JSON.stringify(queuePath)});
    }
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer ${writer} exited ${code}: ${stderr}`))));
  });
}

test('persistKeyToFileRegistry: concurrent registrations from separate processes keep every key', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'key-registry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const queuePath = path.join(dir, 'sigil-queue.jsonl');

  await Promise.all(Array.from({ length: WRITERS }, (_, w) => runWriter(queuePath, w)));

  const registry = JSON.parse(fs.readFileSync(keyRegistryPath(queuePath), 'utf8'));
  const missing = [];
  for (let w = 0; w < WRITERS; w++) {
    for (let i = 0; i < KEYS_PER_WRITER; i++) if (!registry[`w${w}-k${i}`]) missing.push(`w${w}-k${i}`);
  }
  assert.deepEqual(missing, [], `${missing.length} registered keys were dropped by a concurrent writer`);
  assert.equal(fs.existsSync(`${keyRegistryPath(queuePath)}.lock`), false, 'registry lock left behind');
});

test('persistKeyToFileRegistry: an existing key is never overwritten', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'key-registry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const queuePath = path.join(dir, 'sigil-queue.jsonl');

  assert.equal(persistKeyToFileRegistry({ keyId: 'k1', publicKeyPem: 'first' }, queuePath), true);
  assert.equal(persistKeyToFileRegistry({ keyId: 'k1', publicKeyPem: 'second' }, queuePath), false);
  assert.equal(persistKeyToFileRegistry({ keyId: 'k2', publicKeyPem: 'other' }, queuePath), true);

  const registry = JSON.parse(fs.readFileSync(keyRegistryPath(queuePath), 'utf8'));
  assert.equal(registry.k1.public_key_pem, 'first');
  assert.equal(registry.k2.public_key_pem, 'other');
});
