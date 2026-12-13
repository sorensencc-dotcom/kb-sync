import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  getSourceBackend,
  listSourcesBackend,
  loadOfficialClient,
  queryNotebookBackend,
  useCliBackend,
  waitSourceActive,
} from '../scripts/notebooklm/nlm-source-backend.mjs';

const NB = 'nb1';

function tempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), 'nlm-source-backend-'));
  return {
    dir,
    file: (name, body, mode) => {
      const full = path.join(dir, name);
      writeFileSync(full, body);
      if (mode) chmodSync(full, mode);
      return full;
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('useCliBackend follows NLM_CLI, NLM_READ_BACKEND, a missing client, and an injected client', async () => {
  assert.equal(await useCliBackend({ NLM_CLI: '1' }), true);
  assert.equal(await useCliBackend({ NLM_READ_BACKEND: 'cli' }), true);

  const missing = path.join(tmpdir(), `nlm-missing-client-${process.pid}-${Date.now()}.mjs`);
  assert.equal(await useCliBackend({ NLM_NOTEBOOK_CLIENT_PATH: missing }), true);

  const fake = { listSources() {} };
  assert.equal(await useCliBackend({}, fake), false);
});

test('loadOfficialClient imports the module at NLM_NOTEBOOK_CLIENT_PATH', async () => {
  const tmp = tempDir();
  try {
    const clientPath = tmp.file(
      'client.mjs',
      `export function listSources(notebookId) {
        return { sources: [{ id: 'from-file', notebookId }] };
      }
      `,
    );
    const mod = await loadOfficialClient({ NLM_NOTEBOOK_CLIENT_PATH: clientPath });
    assert.deepEqual(await mod.listSources(NB), {
      sources: [{ id: 'from-file', notebookId: NB }],
    });
  } finally {
    tmp.remove();
  }
});

test('listSourcesBackend and getSourceBackend return the fake client sources', async () => {
  const sources = [{
    name: 'notebooks/nb1/sources/src1',
    title: 'Alpha',
    status: 'ACTIVE',
  }];
  const client = {
    async listSources(notebookId) {
      assert.equal(notebookId, NB);
      return { sources };
    },
    async getSource(notebookId, sourceId) {
      assert.equal(notebookId, NB);
      assert.equal(sourceId, 'src1');
      return sources[0];
    },
  };
  assert.deepEqual(await listSourcesBackend(NB, { env: {}, client }), sources);
  assert.deepEqual(await getSourceBackend(NB, 'src1', { env: {}, client }), sources[0]);
});

test('NLM_CLI lists through the CLI and does not call the fake client', async () => {
  const tmp = tempDir();
  try {
    const cli = tmp.file('nlm-stub', '#!/bin/sh\nprintf \'%s\\n\' \'{"sources":[]}\'\n', 0o755);
    let calls = 0;
    const client = {
      async listSources() {
        calls += 1;
        return { sources: [{ id: 'should-not-run' }] };
      },
    };
    const listed = await listSourcesBackend(NB, { cli, env: { NLM_CLI: '1' }, client });
    assert.deepEqual(listed, []);
    assert.equal(calls, 0);
  } finally {
    tmp.remove();
  }
});

test('waitSourceActive polls until ACTIVE, and reports failure or timeout', async () => {
  const seen = [];
  const sleeps = [];
  const polling = {
    async getSource() {
      const status = seen.length === 0 ? 'PROCESSING' : 'ACTIVE';
      seen.push(status);
      return { status };
    },
  };
  await waitSourceActive(NB, 'src1', {
    env: {},
    client: polling,
    timeoutMs: 10000,
    intervalMs: 25,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
  });
  assert.deepEqual(seen, ['PROCESSING', 'ACTIVE']);
  assert.deepEqual(sleeps, [25]);

  await assert.rejects(
    () => waitSourceActive(NB, 'src-fail', {
      env: {},
      client: { async getSource() { return { status: 'FAILED' }; } },
      timeoutMs: 5000,
      sleep: async () => {},
    }),
    /SOURCE_FAILED: src-fail FAILED/,
  );

  let slept = false;
  await assert.rejects(
    () => waitSourceActive(NB, ['src-slow'], {
      env: {},
      client: { async getSource() { return { state: 'PROCESSING' }; } },
      timeoutMs: 0,
      sleep: async () => { slept = true; },
    }),
    /SOURCE_ACTIVE_TIMEOUT: src-slow/,
  );
  assert.equal(slept, false);
});

test('queryNotebookBackend parses JSON stdout from the injected spawn', () => {
  const body = { answer: '42', citations: [{ sourceId: 'src1' }] };
  let captured;
  const parsed = queryNotebookBackend(NB, 'what is up', {
    bash: '/bin/bash',
    spawn(cmd, args, opts) {
      captured = { cmd, args, opts };
      return { status: 0, stdout: JSON.stringify(body) };
    },
  });
  assert.deepEqual(parsed, body);
  assert.equal(captured.cmd, '/bin/bash');
  assert.equal(captured.args[1], NB);
  assert.equal(captured.args[2], 'what is up');
  assert.equal(captured.opts.encoding, 'utf8');
  assert.equal(captured.opts.timeout, 90000);
});
