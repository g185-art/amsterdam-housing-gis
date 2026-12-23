import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {createGateway} from '../staging/gateway.mjs';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

let unavailable = false;
const requests = [];
const api = http.createServer((req, res) => {
  requests.push(req.url);
  res.writeHead(unavailable ? 503 : 200, {'Content-Type': 'application/json'});
  res.end('{"contractVersion":"0"}');
});
let gateway;
try {
  gateway = await createGateway('work/website-dist', await listen(api));
  const origin = await listen(gateway);
  for (const url of ['/', '/website/catalog.json', '/website/config.json', '/website/application-info.js', '/website/assistant-state.js', '/website/assistant-view.js']) {
    assert.equal((await fetch(origin + url)).status, 200);
  }
  const headers=(await fetch(origin+'/')).headers;
  assert.match(headers.get('content-security-policy'),/connect-src 'self'.*frame-ancestors 'none'/);
  assert.equal(headers.get('referrer-policy'),'no-referrer');
  const config = await (await fetch(origin + '/website/config.json')).json();
  assert.deepEqual(config, {v0Endpoint:'/api/v0',allowLocalExtension:false,subscriptionPortal:null});
  const archive=await fetch(origin+'/website/ahi-extension.zip');
  assert.equal(archive.status,200);
  assert.equal(archive.headers.get('content-type'),'application/zip');
  assert.equal(Buffer.from(await archive.arrayBuffer()).readUInt32LE(),0x04034b50);
  assert.equal((await fetch(origin+'/website/other.zip')).status,404);
  for (const url of ['/api/health', '/api/monitor/status', '/api/v0?extra=1',
    '/dashboard.html', '/subscriptions', '/manifest.json', '/.env',
    '/providers/registry.js', '/local-bridge.js', '/model/v0-client.js', '/%2e%2e%2fpackage.json']) {
    assert.equal((await fetch(origin + url)).status, 404, url);
  }
  for (const method of ['HEAD', 'POST']) {
    assert.equal((await fetch(origin + '/api/v0', {method})).status, 405);
  }
  assert.deepEqual(await (await fetch(origin + '/api/v0')).json(), {contractVersion:'0'});
  unavailable = true;
  assert.equal((await fetch(origin + '/api/v0')).status, 503);
  assert.equal((await fetch(origin + '/')).status, 200);
  assert.deepEqual(requests, ['/api/v0', '/api/v0']);
  console.log('PASS staging gateway: exact route, public artifact and upstream failure isolation');
} finally {
  gateway?.close();
  api.close();
}
