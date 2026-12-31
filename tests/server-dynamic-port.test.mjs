import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listenWithDynamicPort, removeEndpointFileIfOwned } from '../core/server-endpoint.mjs';
import { listenCacheDaemonWithDynamicPort, removeCacheDaemonEndpointIfOwned } from '../scripts/mcp-memory-daemon.mjs';

test('listenWithDynamicPort falls back to an ephemeral port on EADDRINUSE and writes endpoint file', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-dynport-'));
  const endpointPath = path.join(tmpDir, 'icf-dashboard-endpoint.json');

  const blocker = http.createServer((_req, res) => res.end('blocker'));
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const occupiedPort = blocker.address().port;

  const target = http.createServer((_req, res) => res.end('ok'));
  try {
    const res = await listenWithDynamicPort(target, {
      requestedPort: occupiedPort,
      host: '127.0.0.1',
      strictPort: false,
      endpointPath,
    });

    assert.equal(res.fellBackToEphemeral, true);
    assert.notEqual(res.port, occupiedPort);
    assert.ok(res.port > 0);
    assert.equal(res.endpoint.port, res.port);
    assert.equal(res.endpoint.baseUrl, `http://127.0.0.1:${res.port}`);
    assert.equal(res.endpoint.trmBacklogUrl, `http://127.0.0.1:${res.port}/api/reporting/trm-backlog?refresh=1`);

    const disk = JSON.parse(fs.readFileSync(endpointPath, 'utf8'));
    assert.equal(disk.port, res.port);
    assert.equal(disk.pid, process.pid);

    removeEndpointFileIfOwned(endpointPath, process.pid + 99999);
    assert.equal(fs.existsSync(endpointPath), true);

    removeEndpointFileIfOwned(endpointPath, process.pid);
    assert.equal(fs.existsSync(endpointPath), false);
  } finally {
    await new Promise((resolve) => target.close(resolve));
    await new Promise((resolve) => blocker.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('listenCacheDaemonWithDynamicPort falls back to an ephemeral port on EADDRINUSE and writes endpoint file', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kbsync-cache-dynport-'));
  const endpointPath = path.join(tmpDir, 'kb-cache-daemon-endpoint.json');

  const blocker = http.createServer((_req, res) => res.end('blocker'));
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const occupiedPort = blocker.address().port;

  const target = http.createServer((_req, res) => res.end('ok'));
  try {
    const res = await listenCacheDaemonWithDynamicPort(target, {
      requestedPort: occupiedPort,
      host: '127.0.0.1',
      strictPort: false,
      endpointPath,
    });

    assert.equal(res.fellBackToEphemeral, true);
    assert.notEqual(res.port, occupiedPort);
    assert.ok(res.port > 0);
    assert.equal(res.endpoint.port, res.port);
    assert.equal(res.endpoint.mcpUrl, `http://127.0.0.1:${res.port}/mcp`);

    const disk = JSON.parse(fs.readFileSync(endpointPath, 'utf8'));
    assert.equal(disk.port, res.port);
    assert.equal(disk.pid, process.pid);

    removeCacheDaemonEndpointIfOwned(endpointPath, process.pid);
    assert.equal(fs.existsSync(endpointPath), false);
  } finally {
    await new Promise((resolve) => target.close(resolve));
    await new Promise((resolve) => blocker.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
