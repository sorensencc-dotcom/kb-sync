#!/usr/bin/env node
import readline from 'node:readline';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDatabase } from '../modules/cache/db-schema.mjs';
import { upsertDocumentToDiskAndCache } from '../modules/cache/vfs-upsert.mjs';
import {
  MAX_RESPONSE_BYTES,
  stripNullish,
  capTextPayload,
  capJsonListPayload,
  handleQueryContextCache,
  handleFetchTopicNote
} from '../modules/cache/context-queries.mjs';

export {
  MAX_RESPONSE_BYTES,
  stripNullish,
  capTextPayload,
  capJsonListPayload,
  handleQueryContextCache,
  handleFetchTopicNote
};

// MCP hosts spawn this with an arbitrary cwd (e.g. C:Windowssystem32), so anchor to the repo.
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_PATH = process.env.KB_CACHE_DB || path.join(REPO_ROOT, '.kb_cache', 'knowledge.db');
const SYNC_STATUS_PATH = path.join(REPO_ROOT, '.sync-status.json');

// Ensure database and schema exist
let db;
try {
  db = getDatabase(DB_PATH, { readonly: false });
} catch (err) {
  process.stderr.write(`[mcp-memory-server] Warning opening DB: ${err.message}\n`);
}

/**
 * Drops nlm_grounded_cache rows that no longer match the currently active
 * knowledge pack, or that have outlived their ttl_ms. Rows written against
 * an older pack generation would otherwise replay stale citations across
 * commits -- see modules/notebooklm/ingest-notebooklm.sh last_sync_pack_sha.
 * @param {import('node:sqlite').DatabaseSync} database
 */
function invalidateStaleCache(database) {
  if (!database) return;

  let currentPackSha = '';
  try {
    const status = JSON.parse(fs.readFileSync(SYNC_STATUS_PATH, 'utf8'));
    currentPackSha = status.last_sync_pack_sha || '';
  } catch {
    // No sync-status.json yet (first run, or notebooklm target never synced) --
    // nothing to compare against, so skip invalidation rather than wipe the cache.
    return;
  }

  if (!currentPackSha) return;

  try {
    database
      .prepare(
        'DELETE FROM nlm_grounded_cache WHERE pack_generation_sha != ? OR (created_at + ttl_ms) < ?'
      )
      .run(currentPackSha, Date.now());
  } catch (err) {
    process.stderr.write(`[mcp-memory-server] Warning invalidating nlm_grounded_cache: ${err.message}\n`);
  }
}

invalidateStaleCache(db);

export function daemonDatabase() {
  return db;
}

export function daemonDatabasePath() {
  return DB_PATH;
}

const SECRET_ARG_KEY_RE =
  /^(?:.*_)?(?:secret|token|password|passwd|api_?key|auth|authorization|bearer|credential|private_?key|confirm|confirmed|force_?confirm)$/i;

const ALL_TOOL_ENTRIES = [
  {
    toolset: 'read',
    definition: {
      name: 'query_context_cache',
      description:
        'Full-text BM25 search across local wiki cache (default limit 5, category "all"). Use to discover topics; use fetch_topic_note to read full content.',
      annotations: {
        title: 'Query context cache',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: {
            type: 'string',
            minLength: 1,
            description: 'Search terms or keywords (supports SQLite FTS5 syntax).'
          },
          category: {
            type: 'string',
            enum: ['all', 'research', 'gap', 'audit', 'source'],
            default: 'all',
            description: 'Document category filter.'
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 50,
            default: 5,
            description: 'Maximum results to return (1-50).'
          }
        },
        required: ['query']
      }
    }
  },
  {
    toolset: 'read',
    definition: {
      name: 'fetch_topic_note',
      description:
        'Read full markdown content of one topic note by kebab-case id or path. Use after query_context_cache when you need the complete document.',
      annotations: {
        title: 'Fetch topic note',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          topic: {
            type: 'string',
            minLength: 1,
            description: "Kebab-case topic id (e.g. 'mobile-websocket-heartbeats')."
          }
        },
        required: ['topic']
      }
    }
  },
  {
    toolset: 'write',
    definition: {
      name: 'vfs_upsert_document',
      description:
        'Write markdown under wiki/ on disk and upsert into SQLite cache and FTS5. Overwrites existing topic file; default path wiki/{category}/{topic}.md.',
      annotations: {
        title: 'Upsert wiki document',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'category', 'content'],
        properties: {
          topic: {
            type: 'string',
            minLength: 1,
            description: 'Canonical kebab-case topic id.'
          },
          category: {
            type: 'string',
            minLength: 1,
            description: 'Namespace category (e.g. research, concepts, utilities).'
          },
          content: {
            type: 'string',
            description: 'Full markdown including optional YAML frontmatter.'
          },
          file_path: {
            type: 'string',
            minLength: 1,
            description: 'Optional relative path under wiki/; defaults to wiki/{category}/{topic}.md.'
          }
        }
      }
    }
  },
  {
    toolset: 'debug',
    definition: {
      name: 'mark_request',
      description:
        'Record one loopback idempotency marker for daemon testing. Retries with the same request id return the stored row.',
      annotations: {
        title: 'Mark loopback request',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['label'],
        properties: {
          label: {
            type: 'string',
            minLength: 1,
            description: 'Loopback marker label.'
          }
        }
      }
    }
  }
];

function parseBoolFlag(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return false;
  const norm = value.trim().toLowerCase();
  return norm === '1' || norm === 'true' || norm === 'yes';
}

export function resolveToolScope(options = {}) {
  const readOnly =
    options.readOnly !== undefined
      ? Boolean(options.readOnly)
      : parseBoolFlag(process.env.KB_MCP_READ_ONLY);

  const enableDebug =
    options.enableDebug !== undefined
      ? Boolean(options.enableDebug)
      : parseBoolFlag(process.env.KB_MCP_ENABLE_DEBUG_TOOLS);

  const rawToolsets =
    options.toolsets !== undefined ? options.toolsets : process.env.KB_MCP_TOOLSETS;

  let requested;
  if (Array.isArray(rawToolsets)) {
    requested = rawToolsets.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  } else if (typeof rawToolsets === 'string' && rawToolsets.trim()) {
    requested = rawToolsets
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  const allowed = new Set(requested && requested.length > 0 ? requested : ['read', 'write']);
  if (enableDebug && (!requested || requested.length === 0)) {
    allowed.add('debug');
  }
  if (readOnly) {
    allowed.delete('write');
    allowed.delete('debug');
  }

  const sorted = [...allowed].sort();
  return {
    readOnly,
    toolsets: allowed,
    key: `${readOnly ? 'ro' : 'rw'}:${sorted.join(',')}`
  };
}

export function getEnabledToolDefinitions(options = {}) {
  const scope = options.toolsets instanceof Set ? options : resolveToolScope(options);
  return ALL_TOOL_ENTRIES.filter((entry) => scope.toolsets.has(entry.toolset)).map(
    (entry) => entry.definition
  );
}

export function buildDynamicInstructions(enabledTools) {
  const names = new Set(enabledTools.map((t) => t.name));
  const parts = ['Local kb-sync knowledge cache MCP server.'];
  if (names.has('query_context_cache') && names.has('fetch_topic_note')) {
    parts.push(
      'Use query_context_cache to search topics by keyword/BM25, then fetch_topic_note to read a specific topic.'
    );
  } else if (names.has('query_context_cache')) {
    parts.push('Use query_context_cache to search topics by keyword/BM25.');
  } else if (names.has('fetch_topic_note')) {
    parts.push('Use fetch_topic_note to read a specific topic note.');
  }
  if (names.has('vfs_upsert_document')) {
    parts.push('Use vfs_upsert_document to write or update markdown notes under wiki/.');
  }
  if (names.has('mark_request')) {
    parts.push('Debug tool mark_request is enabled for loopback idempotency checks.');
  }
  return parts.join(' ');
}

export function validateToolArguments(toolDef, rawArgs) {
  if (rawArgs === undefined || rawArgs === null) {
    rawArgs = {};
  }
  if (typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    return {
      ok: false,
      error: { code: -32602, message: 'Invalid params: arguments must be a JSON object.' }
    };
  }

  const schema = toolDef.inputSchema || {};
  const props = schema.properties || {};
  const required = schema.required || [];

  for (const key of Object.keys(rawArgs)) {
    if (SECRET_ARG_KEY_RE.test(key)) {
      return {
        ok: false,
        error: {
          code: -32602,
          message: `Invalid params: argument '${key}' is not permitted in tool arguments.`
        }
      };
    }
    if (!Object.prototype.hasOwnProperty.call(props, key)) {
      return {
        ok: false,
        error: {
          code: -32602,
          message: `Invalid params: unknown argument '${key}' for tool '${toolDef.name}'.`
        }
      };
    }
  }

  for (const reqKey of required) {
    if (rawArgs[reqKey] === undefined || rawArgs[reqKey] === null) {
      return {
        ok: false,
        error: {
          code: -32602,
          message: `Invalid params: missing required argument '${reqKey}' for tool '${toolDef.name}'.`
        }
      };
    }
  }

  for (const [key, spec] of Object.entries(props)) {
    const val = rawArgs[key];
    if (val === undefined) continue;
    if (spec.type === 'string') {
      if (typeof val !== 'string') {
        return {
          ok: false,
          error: { code: -32602, message: `Invalid params: '${key}' must be a string.` }
        };
      }
      if (spec.minLength !== undefined && val.trim().length < spec.minLength) {
        return {
          ok: false,
          error: { code: -32602, message: `Invalid params: '${key}' must be a non-empty string.` }
        };
      }
      if (spec.enum && !spec.enum.includes(val)) {
        return {
          ok: false,
          error: {
            code: -32602,
            message: `Invalid params: '${key}' must be one of: ${spec.enum.join(', ')}.`
          }
        };
      }
    } else if (spec.type === 'integer') {
      if (typeof val !== 'number' || !Number.isInteger(val)) {
        return {
          ok: false,
          error: { code: -32602, message: `Invalid params: '${key}' must be an integer.` }
        };
      }
      if (spec.minimum !== undefined && val < spec.minimum) {
        return {
          ok: false,
          error: { code: -32602, message: `Invalid params: '${key}' must be >= ${spec.minimum}.` }
        };
      }
      if (spec.maximum !== undefined && val > spec.maximum) {
        return {
          ok: false,
          error: { code: -32602, message: `Invalid params: '${key}' must be <= ${spec.maximum}.` }
        };
      }
    }
  }

  return { ok: true, args: rawArgs };
}

const TOOL_DEFINITIONS = getEnabledToolDefinitions({ readOnly: false, enableDebug: false });

export function handleVfsUpsertDocument(dbInstance, args = {}, options = {}) {
  const repoRoot = options.repoRoot || process.env.KB_REPO_ROOT || REPO_ROOT;
  try {
    const result = upsertDocumentToDiskAndCache(dbInstance, {
      topic: args.topic,
      category: args.category,
      content: args.content,
      file_path: args.file_path,
      repoRoot
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(result)
        }
      ]
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text', text: `vfs_upsert_document failed: ${err.message}` }]
    };
  }
}

export function processRpcMessage(dbInstance, message, scopeOptions = {}) {
  if (!message || typeof message !== 'object') {
    return {
      jsonrpc: '2.0',
      error: { code: -32600, message: 'Invalid Request' },
      id: null
    };
  }

  const { id, method, params } = message;

  // Notifications (no id)
  if (id === undefined || id === null) {
    if (method === 'notifications/initialized') {
      return null;
    }
    return null;
  }

  const enabledTools = getEnabledToolDefinitions(scopeOptions);

  switch (method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'kb-context-cache', version: '1.0.0' },
          instructions: buildDynamicInstructions(enabledTools)
        }
      };

    case 'ping':
      return {
        jsonrpc: '2.0',
        id,
        result: {}
      };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: enabledTools
        }
      };

    case 'tools/call': {
      const { name, arguments: args = {} } = params || {};
      const toolDef = enabledTools.find((t) => t.name === name);
      if (!toolDef) {
        return {
          jsonrpc: '2.0',
          id,
          error: {
            code: -32601,
            message: `Unknown or disabled tool: ${name}`
          }
        };
      }

      const validation = validateToolArguments(toolDef, args);
      if (!validation.ok) {
        return {
          jsonrpc: '2.0',
          id,
          error: validation.error
        };
      }

      if (name === 'query_context_cache') {
        return {
          jsonrpc: '2.0',
          id,
          result: handleQueryContextCache(dbInstance, validation.args)
        };
      }
      if (name === 'fetch_topic_note') {
        return {
          jsonrpc: '2.0',
          id,
          result: handleFetchTopicNote(dbInstance, validation.args)
        };
      }
      if (name === 'vfs_upsert_document') {
        return {
          jsonrpc: '2.0',
          id,
          result: handleVfsUpsertDocument(dbInstance, validation.args)
        };
      }
      if (name === 'mark_request') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: validation.args.label }]
          }
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Unknown tool: ${name}`
        }
      };
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`
        }
      };
  }
}

export function startStdioServer(dbInstance = db) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: false
  });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const res = processRpcMessage(dbInstance, req);
      if (res) {
        process.stdout.write(JSON.stringify(res) + '\n');
      }
    } catch (err) {
      const errRes = {
        jsonrpc: '2.0',
        error: { code: -32700, message: `Parse error: ${err.message}` },
        id: null
      };
      process.stdout.write(JSON.stringify(errRes) + '\n');
    }
  });

  process.stderr.write(`[mcp-memory-server] Started on stdio with DB: ${DB_PATH}\n`);
  return rl;
}

// Start stdio interface if run directly or via alias
if (process.argv[1] && (process.argv[1].endsWith('mcp-memory-server.mjs') || process.argv[1].endsWith('mcp-context-server.mjs'))) {
  startStdioServer();
}
