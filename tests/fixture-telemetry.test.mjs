import assert from 'node:assert/strict';
import test from 'node:test';
import edge from '../edge/worker.mjs';

test('fixture telemetry is authenticated, sanitized, monotonic and isolated from inventory', async () => {
  const inventory={contractVersion:'0',buildings:[],monitorStatus:[],listings:[],history:[],roomTypes:[]};
  let stored;
  const env = {
    FIXTURE_TELEMETRY_TOKEN: 'a'.repeat(64),
    FIXTURE_TELEMETRY: {
      get: async () => stored && JSON.parse(stored),
      put: async (_key, body) => { stored = body; },
    },
    PUBLIC_SNAPSHOT: { get: async () => JSON.stringify(inventory) },
  };
  const request = (path = '/api/monitoring', init) => edge.fetch(new Request('https://example.test' + path, init), env);
  const publish = (body, token = env.FIXTURE_TELEMETRY_TOKEN) => request('/api/monitoring', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
  const at = new Date(Date.now() - 1000).toISOString();
  const fixture = {
    mode: 'fixture', executions: 1, successes: 1, failures: 0, lastSuccess: at,
    lastCheck: at, startedAt: at, activity: [{ at, status: 'healthy_available', targetId: 'private' }],
    qualifiedSources: 0, enabledRealSources: 0, confirmedAvailable: 0, inventory: ['private'],
  };
  assert.equal((await request()).status, 503);
  assert.equal((await publish(fixture, 'wrong')).status, 401);
  assert.equal((await publish({ ...fixture, confirmedAvailable: 1 })).status, 400);
  assert.equal((await publish({ ...fixture, extra: 'x'.repeat(4096) })).status, 400);
  assert.equal((await publish(fixture)).status, 204);
  assert.equal((await publish(fixture)).status, 409);
  assert.equal((await request('/api/monitoring?private=1')).status, 404);
  const response = await request();
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.state, 'online');
  assert.equal(body.provenance, 'cloud-fixture');
  assert.equal(body.lastSuccess, at);
  assert.ok(Date.parse(body.publishedAt) >= Date.parse(at));
  assert.deepEqual(body.activity, [{ at, status: 'healthy_available' }]);
  assert.ok(!stored.includes('private'));
  stored = JSON.stringify({ ...JSON.parse(stored), publishedAt: new Date(Date.now() - 301000).toISOString() });
  assert.equal((await (await request()).json()).state, 'stale');
  assert.equal((await request('/api/v0')).status,503); // An empty fixture is never public inventory.
});

test('publisher normalizes PostgreSQL JSON timestamps before upload', async () => {
  const { createFixturePublisher } = await import('../staging/publish-telemetry.mjs');
  const at = new Date(Date.now() - 1000);
  const sqlJsonAt = at.toISOString().replace('Z', '+00:00');
  const pool = { query: async () => ({ rows: [{
    executions: 1, successes: 1, failures: 0, lastCheck: at, lastSuccess: at,
    activity: [{ at: sqlJsonAt, status: 'healthy_available' }],
  }] }) };
  const uploads = [];
  const publish = createFixturePublisher(pool, at.toISOString(), 'a'.repeat(64), async (url, options) => {
    uploads.push({ url, payload: JSON.parse(options.body) });
    return new Response(null, { status: 204 });
  });
  await publish();
  await publish();
  assert.equal(uploads.length, 1);
  assert.equal(new URL(uploads[0].url).pathname, '/api/monitoring');
  assert.equal(uploads[0].payload.activity[0].at, at.toISOString());
});
