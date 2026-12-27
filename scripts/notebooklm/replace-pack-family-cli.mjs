import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  assertAllowedPackNotebook,
  deleteSourceWithRetry,
  filterPackFamilySources,
  replacePackFamilyAtomic,
  resolveCliInvocation,
  spawnResolvedCli,
  sourceDeleteCommands,
} from '../nlm-pack-replace-gate.mjs';
import { uploadWithTimeoutRetry } from './upload-with-timeout-retry.mjs';

const VALUE_FLAGS = new Set([
  '--cli',
  '--dialect',
  '--notebook-id',
  '--expected-part-count',
  '--timeout-ms',
  '--wait-ms',
  '--pack-file',
]);
const BOOLEAN_FLAGS = new Set(['--dry-run']);

const args = process.argv.slice(2);
const parsed = new Map();
const files = [];

for (let index = 0; index < args.length; index += 1) {
  const token = args[index];
  if (BOOLEAN_FLAGS.has(token)) {
    parsed.set(token, true);
    continue;
  }
  if (VALUE_FLAGS.has(token)) {
    const next = args[index + 1];
    if (next === undefined || next.startsWith('--')) {
      console.error(`Flag ${token} requires a value.`);
      process.exit(2);
    }
    if (token === '--pack-file') files.push(next);
    else parsed.set(token, next);
    index += 1;
    continue;
  }
  console.error(`Unrecognized argument: ${token}`);
  process.exit(2);
}

const cli = parsed.get('--cli') || 'nlm';
const dialect = parsed.get('--dialect') || 'nlm';
const notebookId = parsed.get('--notebook-id');
const expectedPartCount = Number(parsed.get('--expected-part-count'));
const timeoutMs = Number(parsed.get('--timeout-ms')) || 300000;
// ingest-notebooklm.sh passes 90000, which large pack uploads exceed.
const uploadTimeoutMs = Math.max(timeoutMs, 300000);
const waitMs = Number(parsed.get('--wait-ms')) || 3500;
const isDryRun = Boolean(parsed.get('--dry-run'));

if (!notebookId || files.length === 0 || files.some(file => typeof file !== 'string' || !file)) {
  console.error('Usage requires --notebook-id and at least one --pack-file.');
  process.exit(2);
}

const runCli = (commandArgs, commandTimeoutMs = 120000) => {
  const invocation = resolveCliInvocation(cli, commandArgs);
  const result = spawnResolvedCli(spawnSync, invocation, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: Math.max(120000, commandTimeoutMs),
  });
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error?.code === 'ETIMEDOUT') {
    const detail = result.stderr ? `: ${result.stderr}` : '';
    throw Object.assign(new Error(`${result.error.message}${detail}`), { code: 'ETIMEDOUT' });
  }
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || result.error?.message || 'NotebookLM CLI failed');
  }
  return result.stdout;
};

const uploadSource = (id, file) => {
  const output = runCli(dialect === 'nlm'
    ? ['source', 'add', id, '--file', path.resolve(file), '--json']
    : ['source', 'add', '--notebook', id, path.resolve(file), '--json'], uploadTimeoutMs);
  return JSON.parse(output);
};

const listSources = id => {
  const output = runCli(dialect === 'nlm'
    ? ['source', 'list', id, '--json']
    : ['source', 'list', '--notebook', id, '--json']);
  const parsed = JSON.parse(output);
  return Array.isArray(parsed) ? parsed : parsed.sources;
};

const normalizedExpectedPartCount = Number.isFinite(expectedPartCount) && expectedPartCount > 0
  ? expectedPartCount
  : null;

try {
  for (const file of files) {
    assertAllowedPackNotebook(notebookId, file, '');
  }
  if (normalizedExpectedPartCount !== null && files.length !== normalizedExpectedPartCount) {
    throw new Error(
      `Expected ${normalizedExpectedPartCount} pack file(s), received ${files.length}.`
    );
  }

  if (isDryRun) {
    const existingSources = listSources(notebookId);
    const matched = filterPackFamilySources(existingSources, files[0]);
    console.log(JSON.stringify({
      dryRun: true,
      notebookId,
      packFiles: files,
      expectedPartCount: normalizedExpectedPartCount,
      existingSourceCount: Array.isArray(existingSources) ? existingSources.length : 0,
      matchedOldSourceIds: matched.map(s => s.id).filter(Boolean),
    }));
  } else {
    const uploadHelp = runCli(['source', 'add', '--help']);
    if (!uploadHelp.includes('--json')) {
      throw new Error('NotebookLM CLI lacks verified --json support for source uploads.');
    }
    const result = await replacePackFamilyAtomic({
      cli,
      notebookId,
      packFiles: files,
      expectedPartCount: normalizedExpectedPartCount,
      timeoutMs,
      waitMs,
      runList: listSources,
      runUpload: (id, file) => uploadWithTimeoutRetry({
        upload: uploadSource,
        notebookId: id,
        file,
        logWarn: message => console.error(message),
      }),
      runDelete: (sourceId, lease, nbId) => {
        if (!sourceId || !lease?.sourceIds?.includes(sourceId)) {
          throw new Error('NotebookLM source deletion lease did not authorize the requested source ID.');
        }
        const isNlmCli = /\bnlm(\.exe)?$/i.test(cli.trim());
        return deleteSourceWithRetry(runCli, sourceDeleteCommands(isNlmCli, nbId, sourceId), sourceId);
      },
      logInfo: message => console.error(message),
      logWarn: message => console.error(message),
    });
    console.log(JSON.stringify(result));
  }
} catch (error) {
  console.log(JSON.stringify({
    error: error?.message || String(error),
    purgedSourceIds: Array.isArray(error?.purgedSourceIds) ? error.purgedSourceIds : [],
    deletedSourceIds: Array.isArray(error?.deletedSourceIds) ? error.deletedSourceIds : [],
    remainingSourceIds: Array.isArray(error?.remainingSourceIds) ? error.remainingSourceIds : [],
    failedRollbackSourceIds: Array.isArray(error?.failedRollbackSourceIds) ? error.failedRollbackSourceIds : [],
    quarantine: error?.quarantine || null,
  }));
  console.error(error?.stack || error);
  process.exitCode = 1;
}
