// Private fixture gateway only. Select operational facts, never stored diagnostics.
export async function readFixtureMonitoring(pool, lastSuccess, startedAt) {
  const [runs, sources, activity] = await Promise.all([
    pool.query(`SELECT count(*)::int AS executions,
      (count(*) FILTER (WHERE status LIKE 'healthy_%'))::int AS successes,
      (count(*) FILTER (WHERE status IN ('network_error','parser_error')))::int AS failures,
      max(checked_at) AS "lastCheck" FROM monitor_runs`),
    pool.query(`SELECT target_id AS "targetId", building_id AS "buildingId",
      enabled, status, last_check_at AS "lastCheck", last_successful_check_at AS "lastSuccess",
      next_check_at AS "nextCheck", interval_ms AS "intervalMs", listings_found AS observed,
      (SELECT count(*)::int FROM monitor_runs r WHERE r.target_id=m.target_id
         AND r.checked_at > coalesce(m.last_successful_check_at, '-infinity'::timestamptz)
         AND r.status NOT LIKE 'healthy_%') AS "consecutiveUnhealthy"
      FROM monitor_state m ORDER BY target_id`),
    pool.query(`SELECT target_id AS "targetId", checked_at AS at, status
      FROM monitor_runs ORDER BY checked_at DESC, id DESC LIMIT 20`),
  ]);
  const elapsed = lastSuccess ? Date.now() - new Date(lastSuccess).getTime() : Infinity;
  return {
    mode: 'fixture', state: elapsed >= 0 && elapsed < 300000 ? 'online' : 'stale',
    startedAt, lastSuccess, ...runs.rows[0], qualifiedSources: 0,
    enabledRealSources: 0, confirmedAvailable: 0, sources: sources.rows, activity: activity.rows,
  };
}
