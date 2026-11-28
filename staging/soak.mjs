// Private synthetic soak. The only collector is an in-process fixture.
import http from 'node:http';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { configuration } from '../cloud/config.js';
import { poolFor, migrate, seed } from '../cloud/database.js';
import { runTarget } from '../cloud/store.js';
import { readCloudV0 } from '../cloud/v0.js';
import { createGateway } from './gateway.mjs';

if (process.env.AHI_FIXTURE_SOAK_ENABLED !== 'true') throw Error('Fixture soak disabled');
const url = new URL(process.env.SYNTHETIC_DATABASE_URL);
if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.pathname !== '/ahi_fixture_soak') {
  throw Error('Dedicated fixture database ahi_fixture_soak required');
}
const pool = poolFor(url.href);
const stop = new AbortController();
for (const name of ['SIGTERM', 'SIGINT']) process.once(name, () => stop.abort());
const config = configuration({ MONITOR_TARGETS: 'student-experience', STUDENT_EXPERIENCE_INTERVAL_SECONDS: '60' });
const target = config.targets.find(t => t.enabled);
const fixture = {
  check: async () => ({
    plans: [{ sourceId: 'fixture-soak-1', name: 'Synthetic soak observation',
      status: 'available', rent: '€ 1200' }],
    requests: [],
  }),
};

let api, gateway, lastSuccess;
try {
  const { rows: [database] } = await pool.query('SELECT current_database() AS name');
  if (database.name !== 'ahi_fixture_soak') throw Error('Unexpected soak database');
  await migrate(pool);
  await seed(pool, config.targets);
  const cycle = async () => {
    const result = await runTarget(pool, target, fixture, { signal: stop.signal });
    const { rows: [state] } = await pool.query(
      'SELECT last_successful_check_at AS last_success FROM monitor_state WHERE target_id=$1', [target.id]);
    lastSuccess = state.last_success;
    console.log(JSON.stringify({ event: 'fixture_cycle', at: new Date().toISOString(),
      runId: result.runId, skipped: result.skipped, status: result.status, lastSuccess }));
  };
  await cycle();
  api = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method !== 'GET' || req.url !== '/api/v0') {
        res.writeHead(404).end();
        return;
      }
      const snapshot = await readCloudV0(pool);
      res.end(JSON.stringify(snapshot));
    } catch {
      res.writeHead(503).end('{"error":"Fixture snapshot unavailable"}');
    }
  });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const handler = await createGateway(new URL('../work/website-dist/', import.meta.url),
    'http://127.0.0.1:' + api.address().port);
  handler.prependListener('request', (req, res) => {
    res.setHeader('X-AHI-Data-Mode', 'synthetic-fixture');
  });
  const front = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      const healthy = lastSuccess && Date.now() - new Date(lastSuccess).getTime() < 300000;
      res.writeHead(healthy ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ mode: 'synthetic-fixture', healthy: Boolean(healthy), lastSuccess }));
    } else handler.emit('request', req, res);
  });
  gateway = front;
  front.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '::');
  await once(front, 'listening');
  while (!stop.signal.aborted) {
    try { await sleep(60000, undefined, { signal: stop.signal }); }
    catch (error) { if (!stop.signal.aborted) throw error; }
    if (!stop.signal.aborted) await cycle();
  }
} finally {
  gateway?.close();
  api?.close();
  await pool.end();
}
