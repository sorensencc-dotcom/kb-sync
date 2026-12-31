import path from 'node:path';
import { createGatewayServer, PORT, HOST } from '../icf/src/server.mjs';
import { resolveEndpointFilePath, listenWithDynamicPort, removeEndpointFileIfOwned } from './core/server-endpoint.mjs';

export { resolveEndpointFilePath, writeEndpointFile, removeEndpointFileIfOwned, listenWithDynamicPort } from './core/server-endpoint.mjs';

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
