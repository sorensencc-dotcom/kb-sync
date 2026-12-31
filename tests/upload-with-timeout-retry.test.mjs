import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import { uploadWithTimeoutRetry } from '../scripts/notebooklm/upload-with-timeout-retry.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOTEBOOK = 'fixture-only';
const AR = 'repo_knowledge_pack_part_ar.txt';
const AS = 'repo_knowledge_pack_part_as.txt';
const FILE = path.join('packs', AR);
const OLD = { id: 'old-ar', title: AR, status: 'ACTIVE' };

const timeoutError = () => Object.assign(new Error('spawnSync nlm ETIMEDOUT'), { code: 'ETIMEDOUT' });

// Each step is a value to return or an Error to throw.
function fakeUpload(steps) {
  const warnings = [];
  let uploads = 0;
  return {
    warnings,
    uploads: () => uploads,
    run: () => uploadWithTimeoutRetry({
      upload: (notebookId, file) => {
        assert.deepEqual([notebookId, file], [NOTEBOOK, FILE]);
        assert.ok(uploads < steps.length, 'unexpected extra upload');
        const step = steps[uploads++];
        if (step instanceof Error) throw step;
        return step;
      },
      notebookId: NOTEBOOK,
      file: FILE,
      logWarn: message => warnings.push(message),
    }),
  };
}

test('a successful upload returns its own result, uploads once and warns about nothing', async () => {
  const result = { source_id: 'new-1', title: AR };
  const fake = fakeUpload([result]);
  assert.equal(await fake.run(), result);
  assert.equal(fake.uploads(), 1);
  assert.deepEqual(fake.warnings, []);
});

test('a timeout is retried once and only the retry result is returned', async () => {
  const result = { source_id: 'new-2' };
  const fake = fakeUpload([timeoutError(), result]);
  assert.equal(await fake.run(), result);
  assert.equal(fake.uploads(), 2);
  const extraCopy = fake.warnings.filter(message => /extra copy/.test(message));
  assert.equal(extraCopy.length, 1);
  assert.ok(extraCopy[0].includes(AR) && extraCopy[0].includes(NOTEBOOK));
});

test('a failure that is not a timeout is thrown unchanged with no retry', async () => {
  const failure = new Error('403 Forbidden');
  const fake = fakeUpload([failure]);
  await assert.rejects(fake.run(), error => error === failure && error.message === '403 Forbidden');
  assert.equal(fake.uploads(), 1);
});

for (const [name, retryError] of [
  ['another timeout', timeoutError()],
  ['a different error', Object.assign(new Error('403 Forbidden'), { code: 'EFORBIDDEN' })],
]) {
  test(`a retry that fails with ${name} reports it and the possible partial copy`, async () => {
    const { message, code } = retryError;
    const fake = fakeUpload([timeoutError(), retryError]);
    await assert.rejects(fake.run(), error => {
      assert.ok(error.message.startsWith(message));
      assert.match(error.message, /first attempt timed out/);
      assert.match(error.message, /partial copy/);
      assert.ok(error.message.includes(AR) && error.message.includes(NOTEBOOK));
      assert.equal(error.code, code);
      return true;
    });
    assert.equal(fake.uploads(), 2);
  });
}

/**
 * Runs the real CLI and gate with child_process.spawnSync replaced, so no nlm process can start.
 * An upload step may add sources (`lands`), remove some (`removes`), then return an ID
 * (`returns`), fail (`fails`), or time out. A PROCESSING source turns ACTIVE after one listing.
 */
function runCli(t, { uploads, titles = [AR], sources = [OLD], timeoutMs = 90000 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upload-timeout-retry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stateFile = path.join(dir, 'state.json');
  const packFiles = titles.map(title => path.join(dir, title));
  for (const file of packFiles) fs.writeFileSync(file, 'FILE COUNT: 1\ncontent\n');
  const preload = path.join(dir, 'fake-spawn.mjs');
  fs.writeFileSync(preload, `
import childProcess from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const uploads = ${JSON.stringify(uploads)};
let sources = ${JSON.stringify(sources)};
const calls = [];
const ok = stdout => ({ status: 0, stdout, stderr: '' });
const run = (verb, args) => {
  if (verb === 'help') return ok('--json');
  if (verb === 'list') {
    const listing = JSON.stringify(sources);
    for (const source of sources) if (source.status === 'PROCESSING') source.status = 'ACTIVE';
    return ok(listing);
  }
  if (verb === 'delete') { sources = sources.filter(s => s.id !== args[2]); return ok(''); }
  const step = uploads.shift();
  const title = path.basename(args[args.indexOf('--file') + 1]);
  sources = sources.filter(s => !(step.removes || []).includes(s.id));
  sources.push(...(step.lands || []).map(id => ({ id, title, status: 'PROCESSING' })));
  if (step.returns) return ok(JSON.stringify({ source_id: step.returns }));
  if (step.fails) return { status: 1, stdout: '', stderr: step.fails };
  const error = Object.assign(new Error('spawnSync nlm ETIMEDOUT'), { code: 'ETIMEDOUT' });
  return { status: null, stdout: '', stderr: 'Uploading...', error };
};
childProcess.spawnSync = (cmd, args, options) => {
  const verb = args.includes('--help') ? 'help' : args[1];
  calls.push({ verb, args, timeout: options.timeout, sourcesBefore: structuredClone(sources) });
  const result = run(verb, args);
  fs.writeFileSync(${JSON.stringify(stateFile)}, JSON.stringify({ calls, sources }));
  return result;
};
syncBuiltinESMExports();
// Skip the real waits between polls.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (callback, ms, ...rest) => realSetTimeout(callback, 0, ...rest);
`);
  const result = spawnSync(process.execPath, [
    '--import', pathToFileURL(preload).href,
    path.join(REPO_ROOT, 'scripts', 'notebooklm', 'replace-pack-family-cli.mjs'),
    '--cli', 'nlm', '--dialect', 'nlm', '--notebook-id', NOTEBOOK,
    '--expected-part-count', String(packFiles.length), '--timeout-ms', String(timeoutMs), '--wait-ms', '1',
    ...packFiles.flatMap(file => ['--pack-file', file]),
  ], { cwd: dir, encoding: 'utf8', timeout: 30000, maxBuffer: CLI_MAX_BUFFER });
  const { calls, sources: finalSources } = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const deletes = calls.filter(call => call.verb === 'delete');
  return {
    status: result.status,
    stderr: result.stderr,
    output: JSON.parse(result.stdout),
    calls,
    deletes,
    deletedIds: deletes.map(call => call.args[2]),
    finalIds: finalSources.map(source => source.id),
  };
}

for (const [timeoutMs, expected] of [[90000, 300000], [450000, 450000]]) {
  test(`--timeout-ms ${timeoutMs} gives uploads ${expected} ms and leaves other calls at 120000 ms`, t => {
    const run = runCli(t, { timeoutMs, uploads: [{ lands: ['new-1'], returns: 'new-1' }] });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.calls.filter(call => call.verb === 'add').map(call => call.timeout), [expected]);
    const others = run.calls.filter(call => call.verb !== 'add');
    assert.deepEqual([...new Set(others.map(call => call.verb))].sort(), ['delete', 'help', 'list']);
    assert.ok(others.every(call => call.timeout === 120000));
  });
}

test('the source left by a timed-out attempt never reaches a successful run', t => {
  const run = runCli(t, { uploads: [{ lands: ['partial-ar'] }, { lands: ['new-ar'], returns: 'new-ar' }] });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.output.newSourceIds, ['new-ar']);
  assert.ok(!JSON.stringify(run.output).includes('partial-ar'));
  assert.deepEqual(run.deletedIds, ['old-ar']);
  const firstUpload = run.calls.findIndex(call => call.verb === 'add');
  assert.deepEqual(run.calls.slice(firstUpload, firstUpload + 2).map(call => call.verb), ['add', 'add']);
});

test("a failed run never rolls back another process's copy that appeared during a timeout", t => {
  const run = runCli(t, {
    titles: [AR, AS],
    uploads: [
      // While A's upload hangs, process B uploads its own ar and deletes the old one.
      { lands: ['b-ar'], removes: ['old-ar'] },
      { lands: ['a-ar'], returns: 'a-ar' },
      { fails: '403 Forbidden' },
    ],
  });
  assert.equal(run.status, 1);
  assert.match(run.output.error, /403 Forbidden/);
  assert.deepEqual(run.deletedIds, ['a-ar']);
  assert.deepEqual(run.finalIds, ['b-ar']);
});

test('the next run removes a leftover copy, but only after its own upload is ACTIVE', t => {
  const run = runCli(t, {
    sources: [OLD, { id: 'partial-ar', title: AR, status: 'ACTIVE' }],
    uploads: [{ lands: ['new-ar'], returns: 'new-ar' }],
  });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual([...run.deletedIds].sort(), ['old-ar', 'partial-ar']);
  for (const call of run.deletes) {
    assert.equal(call.sourcesBefore.find(source => source.id === 'new-ar')?.status, 'ACTIVE');
  }
  assert.deepEqual(run.finalIds, ['new-ar']);
});

test('two timeouts fail the run and leave the old copies untouched', t => {
  const run = runCli(t, { uploads: [{ lands: ['partial-1'] }, { lands: ['partial-2'] }] });
  assert.equal(run.status, 1);
  assert.match(run.output.error, /ETIMEDOUT/);
  assert.match(run.output.error, /partial copy/);
  assert.deepEqual(run.deletedIds, []);
  assert.ok(run.finalIds.includes('old-ar'));
});

test('an upload error that is not a timeout is not retried', t => {
  const run = runCli(t, { uploads: [{ fails: '403 Forbidden' }] });
  assert.equal(run.status, 1);
  assert.equal(run.calls.filter(call => call.verb === 'add').length, 1);
  assert.deepEqual(run.deletedIds, []);
});

test('a server disconnect is retried once and only the retry result is returned', async () => {
  const disconnect = new Error(JSON.stringify({
    status: 'error',
    error: 'Could not add file source: Server disconnected without sending a response.',
  }));
  const result = { source_id: 'new-3' };
  const fake = fakeUpload([disconnect, result]);
  assert.equal(await fake.run(), result);
  assert.equal(fake.uploads(), 2);
  const extraCopy = fake.warnings.filter(message => /extra copy/.test(message));
  assert.equal(extraCopy.length, 1);
  assert.ok(extraCopy[0].includes('disconnected'));
  assert.ok(extraCopy[0].includes(AR) && extraCopy[0].includes(NOTEBOOK));
});

test('two server disconnects fail the run and report the possible partial copy', t => {
  const disconnect = 'Could not add file source: Server disconnected without sending a response.';
  const run = runCli(t, { uploads: [{ fails: disconnect }, { fails: disconnect }] });
  assert.equal(run.status, 1);
  assert.equal(run.calls.filter(call => call.verb === 'add').length, 2);
  assert.match(run.output.error, /Server disconnected without sending a response/);
  assert.match(run.output.error, /first attempt disconnected/);
  assert.match(run.output.error, /partial copy/);
  assert.deepEqual(run.deletedIds, []);
  assert.ok(run.finalIds.includes('old-ar'));
});
