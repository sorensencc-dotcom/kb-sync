import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import { uploadWithReconcile } from '../scripts/notebooklm/upload-with-reconcile.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOTEBOOK = 'fixture-only';
const TITLE = 'repo_knowledge_pack_part_ar.txt';
const FILE = path.join('packs', TITLE);
const OLD = { id: 'old-ar', title: TITLE, status: 'ACTIVE' };
const source = (id, title = TITLE) => ({ id, title, status: 'ACTIVE' });

const timeoutError = () => Object.assign(new Error('spawnSync nlm ETIMEDOUT'), { code: 'ETIMEDOUT' });

// Each step of `uploads` and `lists` is a value to return or an Error to throw.
// The last list repeats, so a test only spells out the listings that differ.
function fakeNotebook({ uploads, lists }) {
  const calls = { upload: 0, list: 0 };
  const warnings = [];
  const play = step => {
    if (step instanceof Error) throw step;
    return step;
  };
  return {
    calls,
    warnings,
    run: () => uploadWithReconcile({
      upload: (notebookId, file) => {
        assert.deepEqual([notebookId, file], [NOTEBOOK, FILE]);
        assert.ok(calls.upload < uploads.length, 'unexpected extra upload');
        return play(uploads[calls.upload++]);
      },
      list: notebookId => {
        assert.equal(notebookId, NOTEBOOK);
        return play(lists[Math.min(calls.list++, lists.length - 1)]);
      },
      notebookId: NOTEBOOK,
      file: FILE,
      relistDelayMs: 0,
      logWarn: message => warnings.push(message),
    }),
  };
}

test('a successful upload returns its own result and uploads once', async () => {
  const result = { source_id: 'new-1', title: TITLE };
  const nb = fakeNotebook({ uploads: [result], lists: [[OLD]] });
  assert.equal(await nb.run(), result);
  assert.equal(nb.calls.upload, 1);
});

test('a timed-out upload that landed is adopted without a second upload', async () => {
  const nb = fakeNotebook({
    uploads: [timeoutError()],
    lists: [[OLD], [OLD, source('other', 'unrelated.md'), source('new-1')]],
  });
  assert.equal((await nb.run()).source_id, 'new-1');
  assert.equal(nb.calls.upload, 1);
});

test('a timed-out upload that shows up on a later listing is adopted without a second upload', async () => {
  const nb = fakeNotebook({
    uploads: [timeoutError()],
    lists: [[OLD], [OLD], [OLD, source('new-1')]],
  });
  assert.equal((await nb.run()).source_id, 'new-1');
  assert.equal(nb.calls.upload, 1);
});

test('an old same-title source is never adopted; one retry runs instead', async () => {
  const nb = fakeNotebook({
    uploads: [timeoutError(), { source_id: 'new-2' }],
    lists: [[OLD]],
  });
  assert.deepEqual(await nb.run(), { source_id: 'new-2' });
  assert.equal(nb.calls.upload, 2);
  assert.deepEqual(nb.warnings.filter(message => message.includes('new-2')), []);
});

test('a retry that times out but landed is adopted', async () => {
  let uploads = 0;
  const result = await uploadWithReconcile({
    upload: () => {
      uploads += 1;
      throw timeoutError();
    },
    list: () => (uploads === 2 ? [OLD, source('new-2')] : [OLD]),
    notebookId: NOTEBOOK,
    file: FILE,
    relistDelayMs: 0,
    logWarn: () => {},
  });
  assert.equal(result.source_id, 'new-2');
  assert.equal(uploads, 2);
});

test('two timeouts with nothing new throw ETIMEDOUT', async () => {
  const nb = fakeNotebook({ uploads: [timeoutError(), timeoutError()], lists: [[OLD]] });
  await assert.rejects(nb.run(), /ETIMEDOUT/);
  assert.equal(nb.calls.upload, 2);
});

test('a failure that is not a timeout throws at once', async () => {
  const failure = new Error('403 Forbidden');
  const nb = fakeNotebook({ uploads: [failure], lists: [[OLD]] });
  await assert.rejects(nb.run(), error => error === failure);
  assert.equal(nb.calls.upload, 1);
});

test('two new same-title sources after a timeout throw an error naming both', async () => {
  const nb = fakeNotebook({
    uploads: [timeoutError()],
    lists: [[OLD], [OLD, source('new-1'), source('new-2')]],
  });
  await assert.rejects(nb.run(), /new-1.*new-2/);
  assert.equal(nb.calls.upload, 1);
});

test('when the retry succeeds and the first upload also landed, the retry wins with a warning naming both', async () => {
  let uploads = 0;
  const warnings = [];
  const result = await uploadWithReconcile({
    upload: () => {
      uploads += 1;
      if (uploads === 1) throw timeoutError();
      return { source_id: 'new-2' };
    },
    list: () => (uploads === 2 ? [OLD, source('new-1'), source('new-2')] : [OLD]),
    notebookId: NOTEBOOK,
    file: FILE,
    relistDelayMs: 0,
    logWarn: message => warnings.push(message),
  });
  assert.deepEqual(result, { source_id: 'new-2' });
  assert.ok(warnings.some(message => message.includes('new-1') && message.includes('new-2')), warnings.join('\n'));
});

test('a failed duplicate check does not lose a retry that succeeded', async () => {
  let uploads = 0;
  const result = await uploadWithReconcile({
    upload: () => {
      uploads += 1;
      if (uploads === 1) throw timeoutError();
      return { source_id: 'new-2' };
    },
    list: () => {
      if (uploads === 2) throw new Error('503 Service Unavailable');
      return [OLD];
    },
    notebookId: NOTEBOOK,
    file: FILE,
    relistDelayMs: 0,
    logWarn: () => {},
  });
  assert.deepEqual(result, { source_id: 'new-2' });
});

test('no retry runs when the notebook cannot be listed after a timeout', async () => {
  const nb = fakeNotebook({
    uploads: [timeoutError()],
    lists: [[OLD], new Error('503 Service Unavailable')],
  });
  await assert.rejects(nb.run(), /ETIMEDOUT.*503 Service Unavailable/s);
  assert.equal(nb.calls.upload, 1);
});

test('an unreadable listing before the upload stops it, so old IDs cannot look new', async () => {
  const nb = fakeNotebook({ uploads: [{ source_id: 'new-1' }], lists: [undefined] });
  await assert.rejects(nb.run(), /source list/i);
  assert.equal(nb.calls.upload, 0);
});

// Runs the real CLI with child_process.spawnSync replaced, so no nlm process can start.
function runCliWithFakeSpawn(t, { timeoutMs, uploads }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-reconcile-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const callsFile = path.join(dir, 'calls.json');
  const packFile = path.join(dir, TITLE);
  fs.writeFileSync(packFile, 'FILE COUNT: 1\ncontent\n');
  const preload = path.join(dir, 'fake-spawn.mjs');
  fs.writeFileSync(preload, `
import childProcess from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const uploads = ${JSON.stringify(uploads)};
const calls = [];
let sources = [${JSON.stringify(OLD)}];
const ok = stdout => ({ status: 0, stdout, stderr: '' });
childProcess.spawnSync = (cmd, args, options) => {
  const verb = args.includes('--help') ? 'help' : args[1];
  calls.push({ verb, timeout: options.timeout, args });
  fs.writeFileSync(${JSON.stringify(callsFile)}, JSON.stringify(calls));
  if (verb === 'help') return ok('--json');
  if (verb === 'list') return ok(JSON.stringify(sources));
  if (verb === 'delete') { sources = sources.filter(s => s.id !== args[2]); return ok(''); }
  const step = uploads.shift();
  sources.push(...step.lands.map(id => ({ id, title: ${JSON.stringify(TITLE)}, status: 'ACTIVE' })));
  if (step.returns) return ok(JSON.stringify({ source_id: step.returns }));
  const error = Object.assign(new Error('spawnSync nlm ETIMEDOUT'), { code: 'ETIMEDOUT' });
  return { status: null, stdout: '', stderr: 'Uploading...', error };
};
syncBuiltinESMExports();
// Skip the real waits between listings.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, ms, ...rest) => realSetTimeout(callback, 0, ...rest);
`);
  const result = spawnSync(process.execPath, [
    '--import', pathToFileURL(preload).href,
    path.join(REPO_ROOT, 'scripts', 'notebooklm', 'replace-pack-family-cli.mjs'),
    '--cli', 'nlm', '--dialect', 'nlm', '--notebook-id', NOTEBOOK, '--expected-part-count', '1',
    '--timeout-ms', String(timeoutMs), '--wait-ms', '1', '--pack-file', packFile,
  ], { cwd: dir, encoding: 'utf8', timeout: 30000, maxBuffer: CLI_MAX_BUFFER });
  return { result, calls: JSON.parse(fs.readFileSync(callsFile, 'utf8')) };
}

for (const [timeoutMs, expected] of [[90000, 300000], [450000, 450000]]) {
  test(`--timeout-ms ${timeoutMs} gives uploads ${expected} ms and leaves other calls at 120000 ms`, t => {
    const { result, calls } = runCliWithFakeSpawn(t, {
      timeoutMs,
      uploads: [{ lands: ['new-1'], returns: 'new-1' }],
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(calls.filter(call => call.verb === 'add').map(call => call.timeout), [expected]);
    const others = calls.filter(call => call.verb !== 'add');
    assert.deepEqual([...new Set(others.map(call => call.verb))].sort(), ['delete', 'help', 'list']);
    assert.ok(others.every(call => call.timeout === 120000));
  });
}

test('the CLI recovers from a timeout that also wrote to stderr, then deletes only the old source', t => {
  const { result, calls } = runCliWithFakeSpawn(t, { timeoutMs: 90000, uploads: [{ lands: ['new-1'] }] });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).newSourceIds, ['new-1']);
  assert.equal(calls.filter(call => call.verb === 'add').length, 1);
  assert.deepEqual(calls.filter(call => call.verb === 'delete').map(call => call.args[2]), ['old-ar']);
});

test('an extra same-title copy from the first upload does not break the cutover', t => {
  const { result, calls } = runCliWithFakeSpawn(t, {
    timeoutMs: 90000,
    uploads: [{ lands: [] }, { lands: ['new-1', 'new-2'], returns: 'new-2' }],
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).newSourceIds, ['new-2']);
  assert.match(result.stderr, /new-1.*new-2|new-2.*new-1/);
  assert.deepEqual(calls.filter(call => call.verb === 'delete').map(call => call.args[2]), ['old-ar']);
});
