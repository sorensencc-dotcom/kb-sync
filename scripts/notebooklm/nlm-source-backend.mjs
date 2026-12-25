/**
 * Official Google Notebook API vs nlm CLI. Every read/upload choice goes
 * through useCliBackend. Delete and query stay on the CLI.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveBashExecutable } from '../../modules/notebooklm/lib/bash-resolver.mjs';

const NESTED_CLIENT = new URL('../../../scripts/lib/google-notebook-client.mjs', import.meta.url);
const SIBLING_CLIENT = new URL('../../../toolforge/scripts/lib/google-notebook-client.mjs', import.meta.url);
const CHAT_BRIDGE = fileURLToPath(new URL('./run-nlm-chat.sh', import.meta.url));

const clientCache = new Map();
const loadErrors = new Map();
const officialScopeFailedKeys = new Set();
const warnedScopeFallbackKeys = new Set();

export function isAuthScopeError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  if (code === 'AUTH_SCOPE_MISSING' || code === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') {
    return true;
  }
  const msg = String(err.message || err || '');
  return /AUTH_SCOPE_MISSING|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(msg);
}

export function resetBackendStateForTests() {
  clientCache.clear();
  loadErrors.clear();
  officialScopeFailedKeys.clear();
  warnedScopeFallbackKeys.clear();
}

function shouldFallbackToCli(err, env, client) {
  if (!isAuthScopeError(err)) return false;
  if (env?.NLM_READ_BACKEND === 'official') return false;
  const key = cacheKey(env);
  if (!client) {
    officialScopeFailedKeys.add(key);
  }
  if (!warnedScopeFallbackKeys.has(key)) {
    warnedScopeFallbackKeys.add(key);
    console.warn(
      `[NLM-BACKEND] [WARN] Official Notebook API ADC lacks notebook scope (${err.code || 'HTTP 403'}); falling back to nlm CLI.`,
    );
  }
  return true;
}

const ACTIVE = new Set(['2', 'ACTIVE', 'STATUS_ACTIVE']);
const FAILED = new Set(['3', 'FAILED', 'ERROR', 'STATUS_ERROR', 'STATUS_FAILED']);

function cacheKey(env) {
  return env?.NLM_NOTEBOOK_CLIENT_PATH || '::default::';
}

function candidateHrefs(env) {
  if (env?.NLM_NOTEBOOK_CLIENT_PATH) {
    return [pathToFileURL(env.NLM_NOTEBOOK_CLIENT_PATH).href];
  }
  return [NESTED_CLIENT.href, SIBLING_CLIENT.href];
}

export function sourceIdOf(source) {
  if (!source || typeof source !== 'object') return undefined;
  const direct = source.id || source.sourceId || source.source_id;
  if (direct) return direct;
  const name = typeof source.name === 'string' ? source.name : '';
  const slash = name.lastIndexOf('/sources/');
  if (slash === -1) return undefined;
  const id = name.slice(slash + '/sources/'.length);
  return id && !id.includes('/') ? id : undefined;
}

export function sourceTitleOf(source) {
  if (!source || typeof source !== 'object') return undefined;
  return source.title || source.displayName || source.name || undefined;
}

export async function loadOfficialClient(env = process.env) {
  const key = cacheKey(env);
  if (clientCache.has(key)) return clientCache.get(key);
  let loaded = null;
  let error = null;
  for (const href of candidateHrefs(env)) {
    try {
      const mod = await import(href);
      if (typeof mod?.listSources === 'function') {
        loaded = mod;
        error = null;
        break;
      }
      error = new Error(`listSources missing from ${href}`);
    } catch (err) {
      error = err;
    }
  }
  clientCache.set(key, loaded);
  loadErrors.set(key, error);
  return loaded;
}

export async function useCliBackend(env = process.env, client = null) {
  if (env?.NLM_CLI) return true;
  if (env?.NLM_READ_BACKEND === 'cli') return true;
  if (client) return false;
  if (env?.NLM_READ_BACKEND !== 'official' && officialScopeFailedKeys.has(cacheKey(env))) {
    return true;
  }
  return (await loadOfficialClient(env)) == null;
}

function unavailableError(env) {
  const where = env?.NLM_NOTEBOOK_CLIENT_PATH || fileURLToPath(NESTED_CLIENT);
  const detail = loadErrors.get(cacheKey(env))?.message;
  const why = detail ? `: ${detail}` : '';
  return new Error(
    `NOTEBOOK_CLIENT_UNAVAILABLE (${where})${why}. Set NLM_CLI to upload with the CLI instead.`,
  );
}

async function officialClient(env, client) {
  if (await useCliBackend(env, client)) return null;
  return client || (await loadOfficialClient(env));
}

export async function listSourcesBackend(notebookId, { cli = 'nlm', env = process.env, client } = {}) {
  const mod = await officialClient(env, client);
  if (!mod) {
    const { listNotebookSources } = await import('../nlm-pack-replace-gate.mjs');
    return listNotebookSources(cli, notebookId);
  }
  try {
    const listed = await mod.listSources(notebookId);
    return Array.isArray(listed?.sources) ? listed.sources : [];
  } catch (err) {
    if (shouldFallbackToCli(err, env, client)) {
      const { listNotebookSources } = await import('../nlm-pack-replace-gate.mjs');
      return listNotebookSources(cli, notebookId);
    }
    throw err;
  }
}

export async function getSourceBackend(notebookId, sourceId, opts = {}) {
  const { cli = 'nlm', env = process.env, client } = opts;
  const mod = await officialClient(env, client);
  if (!mod) {
    const sources = await listSourcesBackend(notebookId, { cli, env });
    return sources.find((source) => sourceIdOf(source) === sourceId) ?? null;
  }
  try {
    return await mod.getSource(notebookId, sourceId);
  } catch (err) {
    if (shouldFallbackToCli(err, env, client)) {
      const sources = await listSourcesBackend(notebookId, { cli, env });
      return sources.find((source) => sourceIdOf(source) === sourceId) ?? null;
    }
    throw err;
  }
}

function isFailed(source) {
  for (const value of [source?.status, source?.state]) {
    if (value != null && FAILED.has(String(value).toUpperCase())) return String(value).toUpperCase();
  }
  return null;
}

function isActive(source) {
  for (const value of [source?.status, source?.state]) {
    if (value != null && ACTIVE.has(String(value).toUpperCase())) return true;
  }
  return false;
}

export async function waitSourceActive(notebookId, sourceIds, {
  timeoutMs = 300000,
  intervalMs = 4000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  cli = 'nlm',
  env = process.env,
  client,
} = {}) {
  const ids = Array.isArray(sourceIds) ? sourceIds : [sourceIds];
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let pending = false;
    let listedSources;
    let fellBackToCli = false;
    const getListed = async () => {
      if (listedSources === undefined) {
        listedSources = await listSourcesBackend(notebookId, { cli, env });
      }
      return listedSources;
    };
    const mod = await officialClient(env, client);
    for (const id of ids) {
      let source;
      if (!mod || fellBackToCli) {
        const sources = await getListed();
        source = sources.find((s) => sourceIdOf(s) === id) ?? null;
      } else {
        try {
          source = await mod.getSource(notebookId, id);
        } catch (err) {
          if (shouldFallbackToCli(err, env, client)) {
            fellBackToCli = true;
            const sources = await getListed();
            source = sources.find((s) => sourceIdOf(s) === id) ?? null;
          } else {
            throw err;
          }
        }
      }
      const failed = isFailed(source);
      if (failed) throw new Error(`SOURCE_FAILED: ${id} ${failed}`);
      if (!isActive(source)) pending = true;
    }
    if (!pending) return;
    if (Date.now() >= deadline) throw new Error(`SOURCE_ACTIVE_TIMEOUT: ${ids.join(',')}`);
    await sleep(intervalMs);
  }
}

export async function addTextSourceBackend(notebookId, body, { env = process.env, client } = {}) {
  const mod = await officialClient(env, client);
  if (!mod?.addTextSource) throw unavailableError(env);
  return mod.addTextSource(notebookId, body);
}

export async function uploadSourceBackend(notebookId, file, { env = process.env, client } = {}) {
  const mod = await officialClient(env, client);
  if (!mod?.uploadSource) throw unavailableError(env);
  return mod.uploadSource(notebookId, file);
}

export async function deleteSourceBackend(...args) {
  const { deleteNotebookSource } = await import('../nlm-pack-replace-gate.mjs');
  return deleteNotebookSource(...args);
}

// Same bridge verify-grounding-gate uses. run-nlm-chat.sh sources nlm-cli.sh and calls nlm_chat_json.
export function queryNotebookBackend(notebookId, question, opts = {}) {
  const spawn = opts.spawn ?? spawnSync;
  const bash = opts.bash ?? resolveBashExecutable();
  const result = spawn(bash, [CHAT_BRIDGE, notebookId, question], {
    encoding: 'utf8',
    timeout: opts.timeoutMs ?? 90000,
    windowsHide: true,
  });
  if (result?.error) throw result.error;
  if (result?.status !== 0) {
    throw new Error(result?.stderr || result?.stdout || `nlm_chat_json exited ${result?.status}`);
  }
  return JSON.parse(result.stdout);
}
