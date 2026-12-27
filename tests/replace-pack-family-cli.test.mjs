import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';

const REPO_ROOT = process.cwd();
const CLI_PATH = path.join(REPO_ROOT, 'scripts', 'notebooklm', 'replace-pack-family-cli.mjs');

test('replace-pack-family-cli rejects unknown flags with exit code 2', () => {
  const res = spawnSync(
    process.execPath,
    [CLI_PATH, '--notebook-id', 'nb-1', '--pack-file', 'pack_a.txt', '--bogus-flag'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }
  );
  assert.equal(res.status, 2);
  assert.match(res.stderr, /Unrecognized argument: --bogus-flag/);
});

test('replace-pack-family-cli requires at least one --pack-file', () => {
  const res = spawnSync(
    process.execPath,
    [CLI_PATH, '--notebook-id', 'nb-1'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }
  );
  assert.equal(res.status, 2);
  assert.match(res.stderr, /Usage requires --notebook-id and at least one --pack-file/);
});

test('replace-pack-family-cli --dry-run lists matching sources without mutating', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'replace-cli-dryrun-'));
  const fakeNlm = path.join(tmpDir, 'fake-nlm.mjs');
  const logFile = path.join(tmpDir, 'invocations.log');
  const packFile = path.join(tmpDir, 'pack_custom_test.txt');

  fs.writeFileSync(packFile, '# FILE COUNT: 1\nSample pack\n', 'utf8');
  fs.writeFileSync(
    fakeNlm,
    [
      'import fs from "node:fs";',
      `fs.appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
      'const args = process.argv.slice(2);',
      'if (args[0] === "source" && args[1] === "list") {',
      '  console.log(JSON.stringify([',
      '    { id: "src-old", title: "pack_custom_test.txt", status: 2 },',
      '    { id: "src-note", title: "unrelated_note.md", status: 2 }',
      '  ]));',
      '  process.exit(0);',
      '}',
      'process.exit(99);',
    ].join('\n'),
    'utf8'
  );

  try {
    const res = spawnSync(
      process.execPath,
      [
        CLI_PATH,
        '--cli', `node ${fakeNlm}`,
        '--dialect', 'nlm',
        '--notebook-id', 'nb-custom-123',
        '--expected-part-count', '1',
        '--pack-file', packFile,
        '--dry-run',
      ],
      { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }
    );
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout.trim());
    assert.equal(out.dryRun, true);
    assert.equal(out.notebookId, 'nb-custom-123');
    assert.deepEqual(out.matchedOldSourceIds, ['src-old']);

    const calls = fs.readFileSync(logFile, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], ['source', 'list', 'nb-custom-123', '--json']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('replace-pack-family-cli --dry-run rejects software pack routed to historical notebook', () => {
  const res = spawnSync(
    process.execPath,
    [
      CLI_PATH,
      '--notebook-id', '0caf6707-f8f2-4d2a-acd2-020acead55ba',
      '--pack-file', 'pack_agent_harness.txt',
      '--dry-run',
    ],
    { encoding: 'utf8', windowsHide: true, maxBuffer: CLI_MAX_BUFFER }
  );
  assert.equal(res.status, 1);
  const out = JSON.parse(res.stdout.trim());
  assert.match(out.error, /ROUTING_GUARD_VIOLATION/);
});
