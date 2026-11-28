import {readRuntimeProvenance} from './runtime-provenance.js';
import {pathToFileURL} from 'node:url';
import {configuration} from './config.js';
import {migrate, poolFor, seed} from './database.js';
import {runTarget} from './store.js';
import {transport} from './transport.js';
import {readCloudV0, QUALIFIED_CLOUD_TARGETS} from './v0.js';
import {hasSnapshotWriteConfig, snapshotPublisher} from './snapshot-publisher.js';
import {openPilotWindow, pilotAuthorization} from './pilot-window.js';

export async function runScheduled({pool, targets, collector, publish, signal, maxRequests, maxTotalRequests, maxResponseBytes, allowedUrls, requiredRuntimeMode, pilotWindow, log = console.log}) {
 const lock = await pool.connect();
 let locked = false;
 try {
  const {rows:[result]} = await lock.query("SELECT pg_try_advisory_lock(hashtext('housing-scheduled-job')) AS locked");
  locked = result.locked;
  if (!locked) return {skipped:'another_job_running'};
  signal.throwIfAborted();
  if(targets.some(target=>target.enabled)&&requiredRuntimeMode!==undefined){const actual=await readRuntimeProvenance(lock);if(!['production','private-pilot'].includes(requiredRuntimeMode)||actual?.mode!==requiredRuntimeMode)throw Error('Scheduled database runtime mode mismatch');}
  await migrate(pool);
  await seed(pool, targets);
  const pilot = pilotWindow ? await openPilotWindow(lock, pilotWindow) : null;
  const started = performance.now();
  const cpu = process.cpuUsage();
  let targetErrors = 0;
  const requestBudget={remaining:maxTotalRequests??Math.min(1000,(maxRequests??8)*targets.filter(t=>t.enabled).length)};
  for (const target of targets.filter(target => target.enabled)) {
   signal.throwIfAborted();
   if(requestBudget.remaining===0){log(JSON.stringify({event:'scheduled_target_skipped',target:target.id,reason:'job_request_budget'}));continue;}
   try {
    let attempt;
    const scopedCollector = pilot ? {async check(...args) {
     attempt = await pilot.reserve();
     if (!attempt) throw Error('Private pilot window is stopped, exhausted or not due');
     signal.throwIfAborted();
     return collector.check(...args);
    }} : collector;
    const result = await runTarget(pool, target, scopedCollector, {signal,requiredRuntimeMode,collectorOptions:{maxRequests,maxResponseBytes,requestBudget,allowedUrls}});
    if (attempt && result.status?.startsWith('healthy_')) await pilot.complete(attempt);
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

export async function runScheduledFromEnvironment(env, {
 poolFactory = poolFor, collectorFactory = transport, runJob = runScheduled, fetcher = fetch,
 shutdownSignal
} = {}) {
 const config = configuration({...env, MONITOR_TARGETS:env.MONITOR_TARGETS ?? ''});
 const active = config.targets.filter(target => target.enabled);
 const writesConfigured = hasSnapshotWriteConfig(env);
 const publicationConfigured = env.PUBLICATION_APPROVED_UNTIL !== undefined;
 const pilotDatabaseConfigured = env.PILOT_DATABASE_URL !== undefined;
 const mode = env.MONITOR_RUN_MODE ?? 'idle';
 if (!['idle','zero-target-test','private-pilot','production'].includes(mode) ||
     (!env.MONITOR_RUN_MODE && (active.length || writesConfigured || publicationConfigured || pilotDatabaseConfigured))) {
  throw Error('Explicit run mode required: zero-target-test, private-pilot or production');
 }
 if (mode === 'idle' && (active.length || writesConfigured || publicationConfigured || pilotDatabaseConfigured)) {
  throw Error('Idle mode cannot collect or publish');
 }
 if (mode === 'private-pilot' && (writesConfigured || publicationConfigured)) {
  throw Error('Private pilot cannot use public publication configuration');
 }
 if ((mode === 'private-pilot') !== pilotDatabaseConfigured ||
     (mode === 'private-pilot' && (!env.PILOT_DATABASE_URL.trim() || env.DATABASE_URL !== undefined))) {
  throw Error('Private pilot requires an isolated PILOT_DATABASE_URL and no DATABASE_URL');
 }
 if (mode === 'zero-target-test' && (active.length || publicationConfigured ||
     ![undefined,'false'].includes(env.LIVE_MONITORING_APPROVED))) {
  throw Error('Zero-target test cannot enable collection or production publication');
 }
 if (['private-pilot','production'].includes(mode) && !active.length) throw Error('Run mode requires an enabled monitor target');
 const publicationExpires = Date.parse(env.PUBLICATION_APPROVED_UNTIL ?? '');
 if (mode === 'production') {
  if (!Number.isFinite(publicationExpires) || publicationExpires <= Date.now() ||
      ![new Date(publicationExpires).toISOString(),new Date(publicationExpires).toISOString().replace('.000Z','Z')].includes(env.PUBLICATION_APPROVED_UNTIL)) {
   throw Error('Publication approval is missing, invalid or expired');
  }
  if (active.some(target => !QUALIFIED_CLOUD_TARGETS.includes(target.id))) {
   throw Error('Active source is not qualified for public publication');
  }
  if (!writesConfigured) throw Error('Production requires snapshot write configuration');
 }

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
 if (active.some(target => !allowedUrls.has(new URL(target.adapter.url).href))) throw Error('Each enabled source requires its exact approved entry URL');
 const pilotWindow = mode === 'private-pilot' ? pilotAuthorization(env, active, allowedUrls) : undefined;
 if (env.MONITOR_SCHEDULED_AT) {
  const scheduledAt = Date.parse(env.MONITOR_SCHEDULED_AT);
  if (!Number.isFinite(scheduledAt) || scheduledAt > Date.now()) throw Error('Invalid scheduled time');
  const delay = Date.now() - scheduledAt;
  console.log(JSON.stringify({event:'scheduler_delay', delay_ms:delay}));
  if (delay > 120000) throw Error('Scheduled run missed its start window');
 }
 const maxRequests = Number(env.MONITOR_REQUEST_LIMIT ?? (pilotWindow ? 1 : 8));
 if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > 100) throw Error('Invalid request limit');
 const maxTotalRequests=Number(env.MONITOR_JOB_REQUEST_LIMIT??Math.max(1,maxRequests*active.length));
 if(!Number.isInteger(maxTotalRequests)||maxTotalRequests<1||maxTotalRequests>1000)throw Error('Invalid job request limit');
 const maxResponseBytes=Number(env.MONITOR_RESPONSE_BYTE_LIMIT??1048576);
 if(!Number.isSafeInteger(maxResponseBytes)||maxResponseBytes<1||maxResponseBytes>16777216)throw Error('Invalid response byte limit');
 const timeoutSeconds = Number(env.MONITOR_JOB_TIMEOUT_SECONDS ?? 120);
 if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 15 || timeoutSeconds > 300) throw Error('Invalid job timeout');
 const publish = writesConfigured ? snapshotPublisher(env, fetcher,
  mode === 'zero-target-test' ? {mode} : {
   mode, approvedTargets:active.map(t=>t.id), approvedBuildings:active.map(t=>t.adapter.building_id), publicationExpires
  }) : null;
 const databaseUrl = mode === 'private-pilot' ? env.PILOT_DATABASE_URL : config.databaseUrl;
 if (!databaseUrl?.trim()) throw Error('Scheduled database connection is required');
 const deadline = Math.min(Date.now() + timeoutSeconds * 1000,
  active.length ? approvalExpires : Infinity, mode === 'production' ? publicationExpires : Infinity);
 if (deadline <= Date.now()) throw Error('Scheduled authorization window expired');
 const signal = AbortSignal.any([...(shutdownSignal ? [shutdownSignal] : []),
  AbortSignal.timeout(Math.max(1, deadline - Date.now()))]);
 signal.throwIfAborted();
 const pool = poolFactory(databaseUrl);
 let collector;
 try {
  collector = collectorFactory();
  return await runJob({pool, targets:config.targets, collector, publish, signal, maxRequests, maxTotalRequests, maxResponseBytes, allowedUrls, pilotWindow, requiredRuntimeMode:active.length?mode:undefined});
 } finally {
  try { await collector?.close(); } finally { await pool.end(); }
 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const controller = new AbortController();
 for (const name of ['SIGTERM','SIGINT']) process.once(name, () => controller.abort());
 runScheduledFromEnvironment(process.env,{shutdownSignal:controller.signal}).then(result => {
  if (result.skipped) console.log(JSON.stringify(result));
 }).catch(error => {
  console.error(JSON.stringify({event:'scheduled_run_failed', type:error.name}));
  process.exitCode = 1;
 });
}
