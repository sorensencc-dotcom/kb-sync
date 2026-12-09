import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { updateCategoriesData } from '../core/config.mjs';
import { acquireLock } from '../modules/trm/storage/transaction-manager.mjs';

const MODULE_URL = new URL('../core/config.mjs', import.meta.url).href;
const WRITERS = 8;
const PLACEHOLDERS_PER_WRITER = 25;
const BASE = { categories: { daily: { target: 'nb-daily', title: 'Daily', status: 'canonical' } }, placeholders: {} };

function placeholder(key) {
  return { category: key, slug: key.slice('placeholder::'.length), status: 'unmapped', operator_required: true };
}

function runWriter(categoriesPath, writer) {
  const script = `
    const { updateCategoriesData } = await import(${JSON.stringify(MODULE_URL)});
    for (let i = 0; i < ${PLACEHOLDERS_PER_WRITER}; i++) {
      const key = 'placeholder::w${writer}-t' + i;
      updateCategoriesData((data) => {
        data.placeholders ??= {};
        data.placeholders[key] = { category: key, slug: key.slice(13), status: 'unmapped', operator_required: true };
        return data;
      }, { categoriesPath: ${JSON.stringify(categoriesPath)}, timeoutMs: 30000 });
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

function tempCategories(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'categories-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const categoriesPath = path.join(dir, 'categories.json');
  fs.writeFileSync(categoriesPath, JSON.stringify(BASE, null, 2));
  return categoriesPath;
}

test('updateCategoriesData: concurrent writers from separate processes keep every placeholder', async (t) => {
  const categoriesPath = tempCategories(t);

  await Promise.all(Array.from({ length: WRITERS }, (_, w) => runWriter(categoriesPath, w)));

  const data = JSON.parse(fs.readFileSync(categoriesPath, 'utf8'));
  const missing = [];
  for (let w = 0; w < WRITERS; w++) {
    for (let i = 0; i < PLACEHOLDERS_PER_WRITER; i++) {
      if (!data.placeholders[`placeholder::w${w}-t${i}`]) missing.push(`w${w}-t${i}`);
    }
  }
  assert.deepEqual(missing, [], `${missing.length} placeholders were dropped by a concurrent writer`);
  assert.equal(data.categories.daily.target, 'nb-daily');
  assert.equal(fs.existsSync(`${categoriesPath}.lock`), false, 'categories lock left behind');
});

test('updateCategoriesData: undefined from the mutator leaves the file untouched; invalid data is refused', (t) => {
  const categoriesPath = tempCategories(t);
  const before = fs.readFileSync(categoriesPath, 'utf8');

  assert.equal(updateCategoriesData(() => undefined, { categoriesPath }), undefined);
  assert.equal(fs.readFileSync(categoriesPath, 'utf8'), before);

  assert.throws(
    () => updateCategoriesData((data) => {
      data.placeholders['not-a-placeholder'] = placeholder('placeholder::x');
      return data;
    }, { categoriesPath }),
    /CATEGORY_INVARIANT_VIOLATION/,
  );
  assert.equal(fs.readFileSync(categoriesPath, 'utf8'), before);
  assert.equal(fs.existsSync(`${categoriesPath}.lock`), false);
});

test('acquireLock: reclaims dead PID immediately and refuses to reclaim live PID past staleTtlMs', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lock-pid-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lockPath = path.join(dir, 'test.lock');

  // Dead PID (999999) is reclaimed immediately even with a long staleTtlMs.
  fs.writeFileSync(lockPath, '999999');
  const lock = acquireLock(lockPath, { timeoutMs: 250, staleTtlMs: 60000 });
  lock.release();

  // Live PID (current process) is NOT reclaimed even when mtime exceeds staleTtlMs.
  fs.writeFileSync(lockPath, String(process.pid));
  const past = new Date(Date.now() - 10000);
  fs.utimesSync(lockPath, past, past);
  assert.throws(
    () => acquireLock(lockPath, { timeoutMs: 100, staleTtlMs: 1 }),
    /Failed to acquire lock/,
  );
  fs.unlinkSync(lockPath);
});
