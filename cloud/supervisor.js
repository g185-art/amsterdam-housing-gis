import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { runScheduledFromEnvironment } from './scheduled.js';

// Run the same permission, database identity, request and publication checks each cycle.
export async function supervise(env, { signal, run = runScheduledFromEnvironment,
  wait = sleep, log = console.log, now = Date.now } = {}) {
  if (env.MONITOR_SUPERVISOR_ENABLED !== 'true') return;
  const cadence = Number(env.MONITOR_SUPERVISOR_INTERVAL_SECONDS ?? 60) * 1000;
  if (!Number.isSafeInteger(cadence) || cadence < 60000 || cadence > 3600000) {
    throw new Error('Supervisor interval must be 60–3600 seconds');
  }
  if (env.MONITOR_RUN_MODE === 'private-pilot') throw new Error('Private pilot requires individually authorized one-shot checks');
  if (env.MONITOR_SCHEDULED_AT !== undefined) throw new Error('One-shot schedule timestamp is incompatible with supervisor mode');
  let failures = 0;
  while (!signal?.aborted) {
    const started = now();
    log(JSON.stringify({ event: 'monitor_cycle_started', at: new Date(started).toISOString() }));
    try {
      const result = await run(env, { shutdownSignal: signal });
      failures = 0;
      log(JSON.stringify({ event: 'monitor_cycle_completed', at: new Date(now()).toISOString(),
        skipped: result?.skipped ?? null, published: result?.published === true }));
    } catch (error) {
      if (signal?.aborted) break;
      failures++;
      log(JSON.stringify({ event: 'monitor_cycle_failed', at: new Date(now()).toISOString(), kind: error.name }));
    }
    if (signal?.aborted) break;
    const delay = failures ? Math.max(cadence, Math.min(900000, 60000 * 2 ** Math.min(failures, 4))) : Math.max(1000, cadence - (now() - started));
    try {
      await wait(delay, undefined, { signal });
    } catch (error) {
      if (!signal?.aborted) throw error;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stop = new AbortController();
  for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => stop.abort());
  await supervise(process.env, { signal: stop.signal });
}
