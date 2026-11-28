import { fixtureSummary } from '../cloud/fixture-telemetry.mjs';

const endpoint = 'https://amsterdam-housing-intelligence.housing-watch.workers.dev/api/monitoring';

export function createFixturePublisher(pool, startedAt, token, send = fetch) {
  if (!token) return async () => {};
  if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Invalid fixture telemetry token format');
  let nextAttempt = 0;
  return async () => {
    if (Date.now() < nextAttempt) return;
    nextAttempt = Date.now() + 120000;
    try {
      const { rows: [data] } = await pool.query(`
        SELECT count(*)::int AS executions,
          (count(*) FILTER (WHERE status LIKE 'healthy_%'))::int AS successes,
          (count(*) FILTER (WHERE status NOT LIKE 'healthy_%'))::int AS failures,
          max(checked_at) AS "lastCheck",
          max(checked_at) FILTER (WHERE status LIKE 'healthy_%') AS "lastSuccess",
          (SELECT jsonb_agg(r ORDER BY at DESC, id DESC)
             FROM (SELECT id, checked_at AS at, status FROM monitor_runs
                   ORDER BY checked_at DESC, id DESC LIMIT 3) r) AS activity
        FROM monitor_runs`);
      const activity = (data.activity ?? []).map(({ at, status }) => ({
        at: new Date(at).toISOString(), status,
      }));
      const body = fixtureSummary(JSON.parse(JSON.stringify({
        ...data, activity, mode: 'fixture', startedAt,
        qualifiedSources: 0, enabledRealSources: 0, confirmedAvailable: 0,
      })));
      const response = await send(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      await response.body?.cancel();
      console.log(JSON.stringify({ event: 'fixture_telemetry_publication', status: response.status,
        executions: body.executions, lastCheck: body.lastCheck }));
    } catch {
      console.warn(JSON.stringify({ event: 'fixture_telemetry_publication_failed' }));
    }
  };
}
