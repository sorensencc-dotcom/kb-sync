import fs from 'node:fs';
import path from 'node:path';
import { createGatewayServer, PORT, HOST } from '../icf/src/server.mjs';
import { writeFileAtomic } from './core/atomic-write.mjs';
import { acquireLock } from './modules/trm/storage/transaction-manager.mjs';

export function resolveEndpointFilePath(env = process.env) {
  return env.ICF_ENDPOINT_FILE || path.join('C:\\dev\\_status-feed', 'icf-dashboard-endpoint.json');
}

export function writeEndpointFile(endpointPath, { pid, host, port }) {
  const clientHost = (host === '0.0.0.0' || host === '::') ? '127.0.0.1' : host;
  const baseUrl = `http://${clientHost}:${port}`;
  const payload = {
    pid,
    host: clientHost,
    port,
    baseUrl,
    dashboardUrl: `${baseUrl}/dashboard`,
    trmBacklogUrl: `${baseUrl}/api/reporting/trm-backlog?refresh=1`,
    startedAt: new Date().toISOString(),
  };
  const lock = acquireLock(`${endpointPath}.lock`);
  try {
    writeFileAtomic(endpointPath, JSON.stringify(payload, null, 2) + '\n');
  } finally {
    lock.release();
  }
  return payload;
}

export function removeEndpointFileIfOwned(endpointPath, pid = process.pid) {
  try {
    const lock = acquireLock(`${endpointPath}.lock`);
    try {
      if (!fs.existsSync(endpointPath)) return;
      const raw = JSON.parse(fs.readFileSync(endpointPath, 'utf8'));
      if (raw?.pid === pid) {
        fs.unlinkSync(endpointPath);
      }
    } finally {
      lock.release();
    }
  } catch {
    // best-effort cleanup
  }
}

export function listenWithDynamicPort(server, { requestedPort, host, strictPort = false, endpointPath = resolveEndpointFilePath() }) {
  return new Promise((resolve, reject) => {
    let fellBackToEphemeral = false;

    const onListening = () => {
      server.off('error', onError);
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : requestedPort;
      const endpoint = writeEndpointFile(endpointPath, { pid: process.pid, host, port: boundPort });
      resolve({ port: boundPort, endpoint, fellBackToEphemeral });
    };

    const onError = (err) => {
      if (err?.code === 'EADDRINUSE' && !strictPort && !fellBackToEphemeral && requestedPort !== 0) {
        fellBackToEphemeral = true;
        console.warn(`[ICF Gateway Server] Port ${requestedPort} in use; falling back to dynamic ephemeral port.`);
        server.listen(0, host);
        return;
      }
      server.off('listening', onListening);
      reject(err);
    };

    server.on('error', onError);
    server.once('listening', onListening);
    server.listen(requestedPort, host);
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
let server = null;

if (isMain) {
  const requestedPort = process.env.PORT !== undefined ? parseInt(process.env.PORT, 10) : PORT;
  const host = process.env.ICF_HOST || HOST || '0.0.0.0';
  const strictPort = process.env.ICF_STRICT_PORT === '1';
  const endpointPath = resolveEndpointFilePath();

  server = createGatewayServer();
  const { port, endpoint } = await listenWithDynamicPort(server, { requestedPort, host, strictPort, endpointPath });
  console.log(`[ICF Gateway Server] Running at http://${host}:${port} (endpoint: ${endpoint.baseUrl})`);
  console.log(`[ICF Gateway Server] Dashboard: ${endpoint.dashboardUrl}`);
  console.log(`[ICF Gateway Server] Meridian: ${endpoint.baseUrl}/api/reporting/meridian`);

  const cleanup = () => removeEndpointFileIfOwned(endpointPath, process.pid);
  process.once('exit', cleanup);
  process.once('SIGINT', () => { cleanup(); process.exit(0); });
  process.once('SIGTERM', () => { cleanup(); process.exit(0); });
}

export default server;
