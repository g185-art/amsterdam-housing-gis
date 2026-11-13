import {pathToFileURL} from 'node:url';
import {configuration} from './config.js';
import {migrate, poolFor, seed} from './database.js';
import {runTarget} from './store.js';
import {transport} from './transport.js';
import {readCloudV0} from './v0.js';
import {snapshotPublisher} from './snapshot-publisher.js';

export async function runScheduled({pool, targets, collector, publish, signal, maxRequests, allowedUrls, log = console.log}) {
 const lock = await pool.connect();
 let locked = false;
 try {
  const {rows:[result]} = await lock.query("SELECT pg_try_advisory_lock(hashtext('housing-scheduled-job')) AS locked");
  locked = result.locked;
  if (!locked) return {skipped:'another_job_running'};
  signal.throwIfAborted();
  await migrate(pool);
  await seed(pool, targets);
  const started = performance.now();
  const cpu = process.cpuUsage();
  let targetErrors = 0;
  for (const target of targets.filter(target => target.enabled)) {
   signal.throwIfAborted();
   const boundedCollector = {check: (selected, options) => collector.check(selected, {...options, maxRequests, allowedUrls})};
   try {
    const result = await runTarget(pool, target, boundedCollector, {signal});
    log(JSON.stringify({event:'scheduled_target', target:target.id, ...result}));
   } catch (error) {
    signal.throwIfAborted();
    targetErrors++;
    log(JSON.stringify({event:'scheduled_target_failed', target:target.id, type:error.name}));
   }
  }
  signal.throwIfAborted();
  if (targetErrors) throw Error('Target persistence or execution failed');
  if (publish) await publish(await readCloudV0(pool), signal);
  log(JSON.stringify({event:'scheduled_run_completed', duration_ms:Math.round(performance.now()-started),
   node_cpu_us:process.cpuUsage(cpu), node_max_rss_kib:process.resourceUsage().maxRSS}));
  return {published:Boolean(publish)};
 } finally {
  if (locked) await lock.query("SELECT pg_advisory_unlock(hashtext('housing-scheduled-job'))").catch(() => {});
  lock.release();
 }
}

async function main() {
 const env = process.env;
 const config = configuration({...env, MONITOR_TARGETS:env.MONITOR_TARGETS ?? ''});
 const active = config.targets.filter(target => target.enabled);
 if (active.length && env.LIVE_MONITORING_APPROVED !== 'true') throw Error('Live monitoring is disabled');
 // The scheduled release needs a hard request budget. Keep browser-dependent
 // targets on their existing acquisition path until that budget is enforceable.
 if (active.some(target => target.mode !== 'http')) throw Error('Scheduled browser acquisition is not qualified');
 const allowedUrls = new Set((env.MONITOR_APPROVED_URLS ?? '').split(',').filter(Boolean).map(value => {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw Error('Invalid approved source URL');
  return url.href;
 }));
 const approvalExpires = Date.parse(env.MONITOR_APPROVAL_EXPIRES_AT ?? '');
 if (active.length && (!Number.isFinite(approvalExpires) || approvalExpires <= Date.now())) {
  throw Error('Live monitoring approval has expired or has no end time');
 }
 if (active.length && !allowedUrls.size) throw Error('Approved source URLs are required');
 if (env.MONITOR_SCHEDULED_AT) {
  const scheduledAt = Date.parse(env.MONITOR_SCHEDULED_AT);
  if (!Number.isFinite(scheduledAt) || scheduledAt > Date.now()) throw Error('Invalid scheduled time');
  const delay = Date.now() - scheduledAt;
  console.log(JSON.stringify({event:'scheduler_delay', delay_ms:delay}));
  if (delay > 120000) throw Error('Scheduled run missed its start window');
 }
 const maxRequests = Number(env.MONITOR_REQUEST_LIMIT ?? 8);
 if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > 100) throw Error('Invalid request limit');
 const timeoutSeconds = Number(env.MONITOR_JOB_TIMEOUT_SECONDS ?? 120);
 if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 15 || timeoutSeconds > 300) throw Error('Invalid job timeout');
 const publish = snapshotPublisher(env);
 const pool = poolFor(config.databaseUrl);
 const collector = transport();
 const controller = new AbortController();
 for (const name of ['SIGTERM','SIGINT']) process.once(name, () => controller.abort());
 const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(active.length ? Math.min(timeoutSeconds * 1000, Math.max(1, approvalExpires - Date.now())) : timeoutSeconds * 1000)]);
 try {
  const result = await runScheduled({pool, targets:config.targets, collector, publish, signal, maxRequests, allowedUrls});
  if (result.skipped) console.log(JSON.stringify(result));
 } finally {
  try { await collector.close(); } finally { await pool.end(); }
 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 main().catch(error => {
  console.error(JSON.stringify({event:'scheduled_run_failed', type:error.name}));
  process.exitCode = 1;
 });
}
