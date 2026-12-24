import { createFixturePublisher } from '../staging/publish-telemetry.mjs';
import { poolFor } from '../cloud/database.js';
import EmbeddedPostgres from 'embedded-postgres';
import { prepareTestPostgres } from '../scripts/prepare-test-postgres.mjs';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

await prepareTestPostgres();
const directory = await mkdtemp(join(tmpdir(), 'ahi-fixture-'));
const password = randomBytes(20).toString('hex');
const port = 55457;
const websitePort = Number(process.env.AHI_TEST_WEBSITE_PORT ?? 55458);
const origin = 'http://127.0.0.1:' + websitePort;
const databaseUrl = `postgresql://fixture:${password}@127.0.0.1:${port}/ahi_fixture_soak`;
const pg = new EmbeddedPostgres({ databaseDir: directory, user: 'fixture', password,
  port, persistent: false, postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {} });
let child;
async function stopChild() {
  if (!child || child.exitCode !== null || child.signalCode) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  await exited;
}
async function start() {
  child = spawn(process.execPath, ['staging/soak.mjs'], { env: {
    AHI_FIXTURE_SOAK_ENABLED: 'true', HOST: '127.0.0.1', PORT: String(websitePort),
    SYNTHETIC_DATABASE_URL: databaseUrl,
  }, stdio: ['ignore', 'inherit', 'inherit'] });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw Error('Fixture service exited');
    try {
      const health = await fetch(origin + '/healthz');
      if (health.ok) return await health.json();
    } catch {}
    await sleep(50);
  }
  throw Error('Fixture service did not become healthy');
}
try {
  execFileSync(process.execPath, ['scripts/build-website.mjs'], { env: { ...process.env, WEBSITE_V0_ENDPOINT: '/api/v0' } });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('ahi_fixture_soak');
  const first = await start();
  const telemetry = await (await fetch(origin + '/api/monitoring')).json();
  assert.equal(telemetry.mode, "fixture");
  assert.equal(telemetry.executions, 1);
  assert.equal(telemetry.enabledRealSources, 0);
  assert.equal(telemetry.lastSuccess, first.lastSuccess);
  const pool = poolFor(databaseUrl);
  try {
    let published;
    const publish = createFixturePublisher(pool, new Date().toISOString(), 'a'.repeat(64),
      async (url, options) => {
        assert.equal(new URL(url).pathname, '/api/monitoring');
        published = JSON.parse(options.body);
        return new Response(null, { status: 204 });
      });
    await publish();
    assert.equal(published.executions, 1);
    assert.equal(published.lastSuccess, first.lastSuccess);
    assert.deepEqual(published.activity, [{ at: first.lastSuccess, status: 'healthy_available' }]);
  } finally {
    await pool.end();
  }
  const snap = await fetch(origin + '/api/v0');
  assert.equal(snap.headers.get('x-ahi-data-mode'), 'synthetic-fixture');
  const body = await snap.json();
  assert.ok(body.listings.length > 0);
  assert.ok(body.listings.every(row => !row.current_available));
  assert.equal((await fetch(origin + '/')).status, 200);
  if (process.env.AHI_TEST_BROWSER === 'true') {
    const { chromium } = await import('playwright');
    const { mkdir } = await import('node:fs/promises');
    const path = 'work/unified-verification/';
    await mkdir(path, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
      for (const [route, selector, file] of [
        ['', '.building-card', 'home'],
        ['listings', '.discovery-row', 'listings'],
        ['monitoring', '#runtime-evidence', 'monitoring'],
        ['map', '.leaflet-marker-icon', 'map'],
        ['buildings/se-minervahaven', '.room-card', 'minervahaven'],
        ['buildings/xior-karspeldreef', '.room-card', 'xior-karspeldreef'],
        ['buildings/xior-naritaweg', '.room-card', 'xior-naritaweg'],
        ['buildings/domain-south-east', '.room-card', 'ourdomain-south-east'],
        ['buildings/domain-diemen', '.room-card', 'ourdomain-diemen'],
      ]) {
        await page.goto(origin + '/#/' + route);
        await page.waitForSelector(selector);
        if (file.startsWith('xior')) assert.match(await page.locator('.detail-content .notice').first().innerText(), /13 November 2026/);
        if (file === 'monitoring') assert.match(await page.locator(selector).innerText(), /Recorded executions/);
        await page.screenshot({ path: path + file + '.png' });
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(origin + '/#/monitoring');
      await page.waitForSelector('#runtime-evidence');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({ path: path + 'monitoring-mobile.png' });
    } finally { await browser.close(); }
  }
  await stopChild();
  const second = await start();
  assert.equal(first.lastSuccess, second.lastSuccess);
  if (process.env.AHI_TEST_WAIT_FOR_CYCLE === 'true') {
    await sleep(65000);
    const refreshed = await (await fetch(origin + '/api/v0')).json();
    assert.equal(refreshed.history.length, body.history.length);
    assert.ok(Date.parse(refreshed.monitorStatus.find(row => row.monitor_id === 'student-experience').last_success) > Date.parse(second.lastSuccess));
    console.log('PASS: private V0 advanced on the next autonomous fixture cycle');
  }
  console.log('PASS: private fixture website, held-out availability, and persisted observation across restart');
} finally {
  await stopChild();
  await pg.stop();
  await rm(directory, { recursive: true, force: true });
}
