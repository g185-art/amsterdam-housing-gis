import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { configuration } from '../cloud/config.js';
import { poolFor } from '../cloud/database.js';
import { validateSnapshot } from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const origin = 'https://amsterdam-housing-intelligence.housing-watch.workers.dev';
const digest = body => createHash('sha256').update(body).digest('hex');
const assets = ['/', '/website/app.js', '/website/site.css', '/website/catalog.json'];
const env = { ...process.env, MONITOR_RUN_MODE: 'zero-target-test', MONITOR_TARGETS: '', LIVE_MONITORING_APPROVED: 'false', MONITOR_JOB_TIMEOUT_SECONDS: '120' };
assert.equal(configuration(env).targets.filter(target => target.enabled).length, 0);
for (const name of ['DATABASE_URL', 'CF_ACCOUNT_ID', 'CF_KV_NAMESPACE_ID', 'CF_KV_WRITE_TOKEN']) {
  assert.ok(env[name], `Missing ${name}`);
}

function request(path) {
  return fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(8000) });
}

async function staticHashes() {
  const entries = await Promise.all(assets.map(async path => {
    const response = await request(path);
    assert.equal(response.status, 200);
    return [path, digest(Buffer.from(await response.arrayBuffer()))];
  }));
  return Object.fromEntries(entries);
}

function runJob() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['cloud/scheduled.js'], {
      env, stdio: 'inherit', timeout: 150_000, killSignal: 'SIGKILL'
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(Error(`Job failed (${code ?? signal})`));
    });
  });
}

async function databaseEvidence() {
  const pool = poolFor(env.DATABASE_URL);
  try {
    const { rows: [row] } = await pool.query(`
      SELECT (SELECT count(*)::int FROM monitor_state WHERE NOT enabled) AS disabled,
             (SELECT count(*)::int FROM monitor_state WHERE enabled) AS enabled,
             (SELECT count(*)::int FROM monitor_runs) AS runs,
             (SELECT count(*)::int FROM availability_observations) AS observations,
             (SELECT count(*)::int FROM listings) AS listings,
             (SELECT count(*)::int FROM availability_events) AS events,
             (SELECT oid::text FROM pg_class WHERE oid = 'monitor_state'::regclass) AS schema_oid,
             (SELECT oid::text FROM pg_database WHERE datname = current_database()) AS database_oid
    `);
    const { schema_oid, database_oid, ...counts } = row;
    assert.deepEqual(counts, {disabled: 5, enabled: 0, runs: 0, observations: 0, listings: 0, events: 0});
    return { ...counts, schema_oid, database_oid };
  } finally {
    await pool.end();
  }
}

async function waitForSnapshot(previous, startedAt) {
  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    const response = await request('/api/v0');
    if (response.status === 200) {
      const body = await response.text();
      const snapshot = validateSnapshot(JSON.parse(body));
      assert.equal(snapshot.monitorStatus.length, 5);
      for (const status of snapshot.monitorStatus) {
        assert.equal(status.status, 'OFFLINE');
        assert.equal(status.last_checked, null);
        assert.equal(status.last_success, null);
      }
      assert.equal(snapshot.listings.length + snapshot.history.length, 0);
      const times = Object.fromEntries(snapshot.monitorStatus.map(row => [row.monitor_id, row.evaluated_at]));
      if (Object.values(times).every(time => time >= startedAt) &&
          (!previous || Object.keys(times).every(id => times[id] > previous.times[id]))) {
        const hash = digest(body);
        if (previous) assert.notEqual(hash, previous.hash);
        return { times, hash };
      }
    } else {
      assert.equal(response.status, 503);
    }
    await delay(5000);
  }
  throw Error('Public snapshot did not propagate within five minutes');
}

try {
  const baseline = await staticHashes();
  assert.equal((await request('/api/v0')).status, 503);
  let previous;
  let originalDatabase;
  for (const execution of [1, 2]) {
    const startedAt = new Date().toISOString();
    console.log(JSON.stringify({ execution, startedAt, enabledTargets: 0 }));
    await runJob();
    const database = await databaseEvidence();
    if (originalDatabase) assert.deepEqual(database, originalDatabase);
    originalDatabase = database;
    previous = await waitForSnapshot(previous, startedAt);
    assert.deepEqual(await staticHashes(), baseline);
    console.log(JSON.stringify({ execution, database, snapshot: previous, staticHashes: baseline }));
  }
} catch (error) {
  console.error(JSON.stringify({ event: 'e2_verification_failed', type: error.name }));
  process.exitCode = 1;
}
