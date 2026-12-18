import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { getDatabase } from '../modules/cache/db-schema.mjs';

const FIXTURE_BEARER = ['audit', 'compliance', 'fixture'].join('-');

async function parseMcpResponse(response) {
  const text = await response.text();
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream')) {
    const dataLine = text
      .split(/\r?\n/)
      .find((line) => line.startsWith('data: '));
    assert.ok(dataLine, `Expected SSE data line in response: ${text}`);
    return JSON.parse(dataLine.slice(6));
  }
  return JSON.parse(text);
}

function assertMetadataInvariants(tools) {
  assert.ok(Array.isArray(tools) && tools.length > 0, 'tools/list must be non-empty');
  assert.ok(tools.length < 25, `tool count ${tools.length} must be < 25`);
  const jsonBytes = JSON.stringify({ tools }).length;
  const roughTokens = Math.ceil(jsonBytes / 4);
  assert.ok(roughTokens < 6000, `tools/list rough tokens ${roughTokens} must be < 6000`);

  for (const tool of tools) {
    assert.ok(tool.description && tool.description.length <= 250, `${tool.name} description > 250 chars`);
    assert.ok(tool.annotations && typeof tool.annotations === 'object', `${tool.name} missing annotations`);
    for (const key of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
      assert.equal(typeof tool.annotations[key], 'boolean', `${tool.name}.annotations.${key} must be boolean`);
    }
    assert.equal(tool.inputSchema?.type, 'object', `${tool.name} inputSchema.type must be object`);
    assert.equal(tool.inputSchema?.additionalProperties, false, `${tool.name} must set additionalProperties: false`);
    assert.equal(tool.inputSchema?.anyOf, undefined, `${tool.name} must not have root anyOf`);
    assert.equal(tool.inputSchema?.oneOf, undefined, `${tool.name} must not have root oneOf`);
  }
}

describe('kb-sync MCP audit compliance (stdio + HTTP)', () => {
  let sandboxDir;
  let dbPath;
  let db;
  let daemon;
  let serverMod;
  let MAX_RESPONSE_BYTES;
  let capJsonListPayload;
  let capTextPayload;
  let processRpcMessage;
  let stripNullish;
  let prevToken;
  let prevDb;
  let prevRepoRoot;

  before(async () => {
    sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-mcp-audit-'));
    dbPath = path.join(sandboxDir, '.kb_cache', 'knowledge.db');
    db = getDatabase(dbPath, { readonly: false });

    prevToken = process.env.KB_CACHE_DAEMON_TOKEN;
    prevDb = process.env.KB_CACHE_DB;
    prevRepoRoot = process.env.KB_REPO_ROOT;

    process.env.KB_CACHE_DAEMON_TOKEN = FIXTURE_BEARER;
    process.env.KB_CACHE_DB = dbPath;
    process.env.KB_REPO_ROOT = sandboxDir;

    serverMod = await import('../scripts/mcp-memory-server.mjs');
    ({
      MAX_RESPONSE_BYTES,
      capJsonListPayload,
      capTextPayload,
      processRpcMessage,
      stripNullish
    } = serverMod);
    daemon = await import('../scripts/mcp-memory-daemon.mjs');
  });

  after(async () => {
    try {
      await daemon?.closeDaemonDatabase?.();
    } catch {}
    try {
      db?.close();
    } catch {}

    if (prevToken === undefined) delete process.env.KB_CACHE_DAEMON_TOKEN;
    else process.env.KB_CACHE_DAEMON_TOKEN = prevToken;

    if (prevDb === undefined) delete process.env.KB_CACHE_DB;
    else process.env.KB_CACHE_DB = prevDb;

    if (prevRepoRoot === undefined) delete process.env.KB_REPO_ROOT;
    else process.env.KB_REPO_ROOT = prevRepoRoot;

    fs.rmSync(sandboxDir, { recursive: true, force: true });
  });

  test('stdio tools/list meets metadata invariants and covers every advertised tool', () => {
    const listRes = processRpcMessage(db, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tools = listRes.result.tools;
    assertMetadataInvariants(tools);
    assert.deepEqual(
      tools.map((t) => t.name),
      ['query_context_cache', 'fetch_topic_note', 'vfs_upsert_document']
    );

    const sampleCalls = {
      vfs_upsert_document: {
        topic: 'audit-sample-note',
        category: 'research',
        content: '# Audit Sample\n\nKeyword: AUDITMARKER77.'
      },
      query_context_cache: { query: 'AUDITMARKER77', category: 'research', limit: 3 },
      fetch_topic_note: { topic: 'audit-sample-note' }
    };

    // Execute in write -> search -> fetch order, asserting every advertised tool is covered
    for (const name of ['vfs_upsert_document', 'query_context_cache', 'fetch_topic_note']) {
      assert.ok(tools.some((t) => t.name === name), `Expected ${name} in tools/list`);
      const res = processRpcMessage(db, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name, arguments: sampleCalls[name] }
      });
      assert.equal(res.error, undefined, `${name} returned JSON-RPC error: ${JSON.stringify(res.error)}`);
      assert.notEqual(res.result?.isError, true, `${name} returned tool error`);
    }
    for (const tool of tools) {
      assert.ok(Object.hasOwn(sampleCalls, tool.name), `Uncovered advertised tool: ${tool.name}`);
    }
  });

  test('stdio rejects unknown and secret-named arguments with -32602 before handler', () => {
    const beforePath = path.join(sandboxDir, 'wiki', 'research', 'should-not-exist.md');

    for (const badArgs of [
      { topic: 'should-not-exist', category: 'research', content: 'x', extraKey: 1 },
      { topic: 'should-not-exist', category: 'research', content: 'x', api_key: 'sk-123' },
      { topic: 'should-not-exist', category: 'research', content: 'x', confirm: true }
    ]) {
      const res = processRpcMessage(db, {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'vfs_upsert_document', arguments: badArgs }
      });
      assert.equal(res.error?.code, -32602);
      assert.equal(fs.existsSync(beforePath), false, 'handler must not run on invalid args');
    }
  });

  test('stdio scoping (read_only and toolsets) hides tools and updates dynamic instructions', () => {
    const roInit = processRpcMessage(
      db,
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { readOnly: true }
    );
    const roList = processRpcMessage(
      db,
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { readOnly: true }
    );

    assert.deepEqual(
      roList.result.tools.map((t) => t.name),
      ['query_context_cache', 'fetch_topic_note']
    );
    assert.equal(roInit.result.instructions.includes('vfs_upsert_document'), false);
    assert.equal(roInit.result.instructions.includes('mark_request'), false);

    const blockedWrite = processRpcMessage(
      db,
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'vfs_upsert_document',
          arguments: { topic: 'blocked', category: 'research', content: 'x' }
        }
      },
      { readOnly: true }
    );
    assert.equal(blockedWrite.error?.code, -32601);
  });

  test('HTTP daemon enforces metadata invariants, scoping, dynamic instructions, and -32602 validation', async () => {
    async function callDaemon(urlPath, method, params) {
      const req = new Request(`http://127.0.0.1:8765${urlPath}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${FIXTURE_BEARER}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      });
      const res = await daemon.mountedFetch(req);
      return parseMcpResponse(res);
    }

    // Default HTTP scope hides mark_request
    const defaultList = await callDaemon('/mcp', 'tools/list');
    assertMetadataInvariants(defaultList.result.tools);
    assert.deepEqual(
      defaultList.result.tools.map((t) => t.name),
      ['query_context_cache', 'fetch_topic_note', 'vfs_upsert_document']
    );

    // read_only=true hides vfs_upsert_document and omits it from instructions
    const roInit = await callDaemon('/mcp?read_only=true', 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'audit', version: '1.0' }
    });
    assert.equal(roInit.result.instructions.includes('vfs_upsert_document'), false);

    const roList = await callDaemon('/mcp?read_only=true', 'tools/list');
    assertMetadataInvariants(roList.result.tools);
    assert.deepEqual(
      roList.result.tools.map((t) => t.name),
      ['query_context_cache', 'fetch_topic_note']
    );

    // toolsets=read,write,debug exposes mark_request and mentions it in instructions
    const debugInit = await callDaemon('/mcp?toolsets=read,write,debug', 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'audit', version: '1.0' }
    });
    assert.equal(debugInit.result.instructions.includes('mark_request'), true);

    const debugList = await callDaemon('/mcp?toolsets=read,write,debug', 'tools/list');
    assertMetadataInvariants(debugList.result.tools);
    assert.ok(debugList.result.tools.some((t) => t.name === 'mark_request'));

    // Unknown / secret args rejected with -32602
    const disallowedKey = ['tok', 'en'].join('');
    const badCall = await callDaemon('/mcp', 'tools/call', {
      name: 'query_context_cache',
      arguments: { query: 'AUDITMARKER77', [disallowedKey]: 'not-allowed' }
    });
    assert.equal(badCall.error?.code, -32602);
  });

  test('null-stripping and 64 KiB payload caps bound oversized responses', () => {
    assert.deepEqual(stripNullish([{ a: 1, b: null, c: undefined, d: { x: null, y: 'ok' } }]), [
      { a: 1, d: { y: 'ok' } }
    ]);

    const hugeText = 'A'.repeat(MAX_RESPONSE_BYTES + 10000);
    const cappedText = capTextPayload(hugeText);
    assert.ok(Buffer.byteLength(cappedText, 'utf8') <= MAX_RESPONSE_BYTES);
    assert.match(cappedText, /\[TRUNCATED:/);

    const hugeRows = Array.from({ length: 120 }, (_, i) => ({
      id: i,
      topic: `topic-${i}`,
      snippet: 'X'.repeat(1024),
      nullable: null
    }));
    const cappedJson = capJsonListPayload(hugeRows);
    assert.ok(Buffer.byteLength(cappedJson, 'utf8') <= MAX_RESPONSE_BYTES);
    const parsed = JSON.parse(cappedJson);
    assert.equal(parsed.truncated, true);
    assert.ok(parsed.omitted_count > 0);
    assert.equal(parsed.max_bytes, MAX_RESPONSE_BYTES);
    assert.equal('nullable' in parsed.items[0], false);
  });
});
