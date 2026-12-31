import { createMcpHandler, localhostAllowedOrigins, McpServer, originValidationResponse } from "@modelcontextprotocol/server";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";
import { toNodeHandler } from "@modelcontextprotocol/node";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { DEFAULT_DB_PATH, walCheckpoint } from "../modules/cache/db-schema.mjs";
import { applyIdempotency, createLedger } from "./mcp-idempotency.mjs";
import { writeFileAtomic } from "../core/atomic-write.mjs";
import { acquireLock } from "../modules/trm/storage/transaction-manager.mjs";

const require = createRequire(import.meta.url);
const zodEntry = require.resolve("zod", {
  paths: [path.dirname(require.resolve("@modelcontextprotocol/server"))],
});
const { z } = await import(pathToFileURL(zodEntry).href);

export const CALLER_SUBJECT = "local:kb-sync";

/**
 * Require Authorization: Bearer <KB_CACHE_DAEMON_TOKEN> for HTTP daemon access.
 * When the env token is unset/empty, reject with 401 (HTTP mode must be configured).
 * Uses timing-safe compare when lengths match.
 *
 * @param {Request} request
 * @returns {Response|null} 401 Response when unauthorized, else null
 */
export function assertDaemonAuth(request) {
  const expected = process.env.KB_CACHE_DAEMON_TOKEN;
  if (expected == null || String(expected).length === 0) {
    return new Response(
      JSON.stringify({
        error: "unauthorized",
        message: "KB_CACHE_DAEMON_TOKEN must be set for HTTP daemon access",
      }),
      {
        status: 401,
        headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
      },
    );
  }

  const header = request.headers.get("authorization") || request.headers.get("Authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) {
    return new Response(
      JSON.stringify({ error: "unauthorized", message: "Missing or invalid Authorization Bearer token" }),
      {
        status: 401,
        headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
      },
    );
  }

  const provided = match[1];
  const expectedBuf = Buffer.from(String(expected), "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return new Response(
      JSON.stringify({ error: "unauthorized", message: "Invalid daemon token" }),
      {
        status: 401,
        headers: { "content-type": "application/json", "www-authenticate": "Bearer" },
      },
    );
  }

  return null;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function readJournalMode(database) {
  const row = database?.prepare("PRAGMA journal_mode").get();
  return String(row?.journal_mode || row?.journalMode || "").toLowerCase();
}

export function createHealthResponse(started, port) {
  if (!started?.memory?.daemonDatabase) {
    return jsonResponse({ status: "starting" }, 503);
  }

  const dbMode = readJournalMode(started.memory.daemonDatabase());
  if (dbMode !== "wal") {
    return jsonResponse({ status: "degraded", port, db_mode: dbMode || "unknown" }, 503);
  }

  return jsonResponse({ status: "ok", port, db_mode: dbMode });
}

function prepareDatabaseEnv() {
  if (process.env.KB_CACHE_DB) {
    return {
      source: process.env.KB_CACHE_DB_SOURCE || null,
      dest: path.resolve(process.env.KB_CACHE_DB),
      copied: false,
    };
  }
  // Open the canonical knowledge.db directly in WAL mode (configured by getDatabase in
  // modules/cache/db-schema.mjs) instead of creating a stale VACUUM INTO daemon-copy.
  const target = path.resolve(process.env.KB_CACHE_DB_SOURCE || DEFAULT_DB_PATH);
  process.env.KB_CACHE_DB = target;
  return { source: target, dest: target, copied: false };
}

export async function loadOptionalSkillsCatalog(skillsDir = process.env.KB_CACHE_SKILLS_DIR) {
  const trimmed = typeof skillsDir === "string" ? skillsDir.trim() : "";
  if (!trimmed) return null;
  return loadSkills(path.resolve(trimmed), { strict: true });
}

let loading;

export function loadDaemon() {
  if (!loading) loading = loadDaemonOnce();
  return loading;
}

async function loadDaemonOnce() {
  const paths = prepareDatabaseEnv();
  // mcp-memory-server.mjs reads KB_CACHE_DB and opens the file at import.
  const memory = await import("./mcp-memory-server.mjs");
  const opened = memory.daemonDatabasePath();
  if (path.resolve(opened) !== path.resolve(paths.dest)) {
    throw new Error(`daemon opened ${opened}, expected ${paths.dest}`);
  }

  const skillsCatalog = await loadOptionalSkillsCatalog();
  const ledger = createLedger();
  const mutations = new Set(["mark_request", "vfs_upsert_document"]);
  const executions = { mark_request: 0 };
  const handlersByScope = new Map();

  const toolSchemas = {
    mark_request: z.strictObject({
      label: z.string().min(1),
    }),
    query_context_cache: z.strictObject({
      query: z.string().min(1),
      category: z.enum(["all", "research", "gap", "audit", "source"]).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    fetch_topic_note: z.strictObject({
      topic: z.string().min(1),
    }),
    vfs_upsert_document: z.strictObject({
      topic: z.string().min(1),
      category: z.string().min(1),
      content: z.string(),
      file_path: z.string().min(1).optional(),
    }),
  };

  function getScopedHandler(scope) {
    let cached = handlersByScope.get(scope.key);
    if (cached) return cached;

    const enabledTools = memory.getEnabledToolDefinitions(scope);
    const instructions = memory.buildDynamicInstructions(enabledTools);

    cached = createMcpHandler(() => {
      const server = new McpServer(
        { name: "local-context-cache", version: "1.0.0" },
        { instructions, ...(skillsCatalog ? { extensions: [skillsCatalog] } : {}) },
      );
      const database = memory.daemonDatabase();
      for (const def of enabledTools) {
        const inputSchema = toolSchemas[def.name];
        if (!inputSchema) continue;
        const config = {
          description: def.description,
          annotations: def.annotations,
          inputSchema,
        };
        if (def.name === "mark_request") {
          server.registerTool(def.name, config, async ({ label }) => {
            executions.mark_request += 1;
            return {
              content: [{ type: "text", text: label }],
              structuredContent: { label, executions: executions.mark_request },
            };
          });
        } else if (def.name === "query_context_cache") {
          server.registerTool(def.name, config, async (args) =>
            memory.handleQueryContextCache(database, args),
          );
        } else if (def.name === "fetch_topic_note") {
          server.registerTool(def.name, config, async (args) =>
            memory.handleFetchTopicNote(database, args),
          );
        } else if (def.name === "vfs_upsert_document") {
          server.registerTool(def.name, config, async (args) =>
            memory.handleVfsUpsertDocument(database, args),
          );
        }
      }
      return server;
    });

    handlersByScope.set(scope.key, cached);
    return cached;
  }

  const defaultScope = memory.resolveToolScope();
  const handler = getScopedHandler(defaultScope);

  return {
    memory,
    paths,
    handler,
    getScopedHandler,
    ledger,
    mutations,
    skillsEnabled: Boolean(skillsCatalog),
  };
}

function resolveScopeFromUrl(memory, url) {
  const readOnlyParam = url.searchParams.get("read_only");
  const toolsetsParam = url.searchParams.get("toolsets");
  const baseScope = memory.resolveToolScope();
  const queryReadOnly =
    readOnlyParam === "1" || String(readOnlyParam || "").toLowerCase() === "true";
  return memory.resolveToolScope({
    readOnly: baseScope.readOnly || queryReadOnly,
    toolsets: toolsetsParam !== null ? toolsetsParam : [...baseScope.toolsets],
  });
}

export async function mountedFetch(request) {
  const started = await loadDaemon();
  const rejected = originValidationResponse(request, localhostAllowedOrigins());
  if (rejected) return rejected;
  const unauthorized = assertDaemonAuth(request);
  if (unauthorized) return unauthorized;
  const url = new URL(request.url);
  const port = Number(process.env.KB_CACHE_DAEMON_PORT || 8765);
  if (request.method === "GET" && url.pathname === "/health") {
    return createHealthResponse(started, port);
  }
  const scope = resolveScopeFromUrl(started.memory, url);
  if (request.method === "POST") {
    try {
      const parsed = await request.clone().json();
      if (parsed && parsed.method === "tools/call") {
        const enabledTools = started.memory.getEnabledToolDefinitions(scope);
        const toolDef = enabledTools.find((t) => t.name === parsed.params?.name);
        if (toolDef) {
          const validation = started.memory.validateToolArguments(
            toolDef,
            parsed.params?.arguments,
          );
          if (!validation.ok) {
            return jsonResponse(
              { jsonrpc: "2.0", id: parsed.id ?? null, error: validation.error },
              400,
            );
          }
        }
      }
    } catch {
      // Let downstream MCP handler report JSON parse errors
    }
  }
  const scopedHandler = started.getScopedHandler(scope);
  return applyIdempotency(request, {
    mutations: started.mutations,
    ledger: started.ledger,
    fixedPrincipal: CALLER_SUBJECT,
    fetchHandler: (next) => scopedHandler.fetch(next),
  });
}

export function createHttpServer() {
  const nodeHandler = toNodeHandler({ fetch: mountedFetch });
  return http.createServer((req, res) => {
    nodeHandler(req, res);
  });
}

export async function closeDaemonDatabase() {
  const { memory } = await loadDaemon();
  const database = memory.daemonDatabase();
  if (!database) return;
  walCheckpoint(database, "TRUNCATE");
  database.close();
}

export function resolveCacheDaemonEndpointPath(env = process.env) {
  return env.KB_CACHE_DAEMON_ENDPOINT_FILE || path.join("C:\\dev\\_status-feed", "kb-cache-daemon-endpoint.json");
}

export function writeCacheDaemonEndpointFile(endpointPath, { pid, host, port }) {
  const baseUrl = `http://${host}:${port}`;
  const payload = {
    pid,
    host,
    port,
    baseUrl,
    mcpUrl: `${baseUrl}/mcp`,
    healthUrl: `${baseUrl}/health`,
    startedAt: new Date().toISOString(),
  };
  const lock = acquireLock(`${endpointPath}.lock`);
  try {
    writeFileAtomic(endpointPath, JSON.stringify(payload, null, 2) + "\n");
  } finally {
    lock.release();
  }
  return payload;
}

export function removeCacheDaemonEndpointIfOwned(endpointPath, pid = process.pid) {
  try {
    const lock = acquireLock(`${endpointPath}.lock`);
    try {
      if (!fs.existsSync(endpointPath)) return;
      const raw = JSON.parse(fs.readFileSync(endpointPath, "utf8"));
      if (raw?.pid === pid) fs.unlinkSync(endpointPath);
    } finally {
      lock.release();
    }
  } catch {}
}

export function listenCacheDaemonWithDynamicPort(
  server,
  {
    requestedPort = Number(process.env.KB_CACHE_DAEMON_PORT || 8765),
    host = "127.0.0.1",
    strictPort = process.env.KB_CACHE_DAEMON_STRICT_PORT === "1",
    endpointPath = resolveCacheDaemonEndpointPath(),
  } = {},
) {
  return new Promise((resolvePromise, rejectPromise) => {
    let fellBackToEphemeral = false;
    const onListening = () => {
      server.off("error", onError);
      const addr = server.address();
      const boundPort = typeof addr === "object" && addr ? addr.port : requestedPort;
      const endpoint = writeCacheDaemonEndpointFile(endpointPath, { pid: process.pid, host, port: boundPort });
      resolvePromise({ port: boundPort, endpoint, fellBackToEphemeral });
    };
    const onError = (err) => {
      if (err?.code === "EADDRINUSE" && !strictPort && !fellBackToEphemeral && requestedPort !== 0) {
        fellBackToEphemeral = true;
        process.stderr.write(`[mcp-memory-daemon] Port ${requestedPort} in use; falling back to dynamic ephemeral port.\n`);
        server.listen(0, host);
        return;
      }
      server.off("listening", onListening);
      rejectPromise(err);
    };
    server.on("error", onError);
    server.once("listening", onListening);
    server.listen(requestedPort, host);
  });
}

const entryUrl = pathToFileURL(path.resolve(process.argv[1] || "")).href;
if (entryUrl === import.meta.url) {
  const started = await loadDaemon();
  const requestedPort = Number(process.env.KB_CACHE_DAEMON_PORT || 8765);
  const endpointPath = resolveCacheDaemonEndpointPath();
  const server = createHttpServer();
  let closing = false;

  function shutdown() {
    if (closing) return;
    closing = true;
    removeCacheDaemonEndpointIfOwned(endpointPath, process.pid);
    fs.rmSync(`${started.paths.dest}.ready`, { force: true });
    server.close(() => {
      closeDaemonDatabase()
        .then(() => process.exit(0))
        .catch((error) => {
          process.stderr.write(`[mcp-memory-daemon] shutdown failed: ${error.message}\n`);
          process.exit(1);
        });
    });
    server.closeAllConnections?.();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  if (process.env.KB_CACHE_DAEMON_STOP_ON_STDIN === "1") {
    process.stdin.on("end", shutdown);
    process.stdin.resume();
  }

  if (!process.env.KB_CACHE_DAEMON_TOKEN) {
    process.stderr.write(
      "[mcp-memory-daemon] WARNING: KB_CACHE_DAEMON_TOKEN is unset; all HTTP requests will return 401 Unauthorized.\n",
    );
  }

  const { port } = await listenCacheDaemonWithDynamicPort(server, {
    requestedPort,
    host: "127.0.0.1",
    endpointPath,
  });
  const { source, dest } = started.paths;
  const banner = `kb-sync daemon http://127.0.0.1:${port}/mcp subject ${CALLER_SUBJECT} source ${source} opened ${dest}\n`;
  fs.writeFileSync(`${dest}.ready`, `${source}\n${dest}\n`);
  process.stdout.write(banner);
}
