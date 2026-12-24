import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  deleteSourceWithRetry,
  replacePackFamilyAtomic,
  resolveCliInvocation,
  spawnResolvedCli,
  sourceDeleteCommands,
} from '../nlm-pack-replace-gate.mjs';
import { uploadWithReconcile } from './upload-with-reconcile.mjs';

const args = process.argv.slice(2);
const value = flag => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};
const files = [];
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--pack-file') files.push(args[index + 1]);
}

const cli = value('--cli') || 'nlm';
const dialect = value('--dialect') || 'nlm';
const notebookId = value('--notebook-id');
const expectedPartCount = Number(value('--expected-part-count'));
const timeoutMs = Number(value('--timeout-ms')) || 300000;
// ingest-notebooklm.sh passes 90000, which large pack uploads exceed.
const uploadTimeoutMs = Math.max(timeoutMs, 300000);
const waitMs = Number(value('--wait-ms')) || 3500;

if (!notebookId || files.some(file => typeof file !== 'string' || !file)) {
  console.error('Usage requires --notebook-id and at least one --pack-file.');
  process.exit(2);
}

const runCli = (commandArgs, commandTimeoutMs = 120000) => {
  const invocation = resolveCliInvocation(cli, commandArgs);
  const result = spawnResolvedCli(spawnSync, invocation, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: commandTimeoutMs,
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

const listSources = id => {
  const output = runCli(dialect === 'nlm'
    ? ['source', 'list', id, '--json']
    : ['source', 'list', '--notebook', id, '--json']);
  const parsed = JSON.parse(output);
  return Array.isArray(parsed) ? parsed : parsed.sources;
};

const uploadSource = (id, file) => {
  const output = runCli(dialect === 'nlm'
    ? ['source', 'add', id, '--file', path.resolve(file), '--json']
    : ['source', 'add', '--notebook', id, path.resolve(file), '--json'], uploadTimeoutMs);
  return JSON.parse(output);
};

try {
  const uploadHelp = runCli(['source', 'add', '--help']);
  if (!uploadHelp.includes('--json')) {
    throw new Error('NotebookLM CLI lacks verified --json support for source uploads.');
  }
  const result = await replacePackFamilyAtomic({
    cli,
    notebookId,
    packFiles: files,
    expectedPartCount: Number.isFinite(expectedPartCount) && expectedPartCount > 0 ? expectedPartCount : null,
    timeoutMs,
    waitMs,
    runList: listSources,
    runUpload: (id, file) => uploadWithReconcile({
      upload: uploadSource,
      list: listSources,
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
