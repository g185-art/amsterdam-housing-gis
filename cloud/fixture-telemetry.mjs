// Public allowlist. Never forward private monitoring rows or inventory.
export function fixtureSummary(value, now = Date.now()) {
  const { executions, successes, failures, lastSuccess, lastCheck, startedAt, activity } = value;
  const timestamp = x => {
    const ms = Date.parse(x);
    if (typeof x !== 'string' || !Number.isFinite(ms) || new Date(ms).toISOString() !== x ||
        ms > now + 10000) throw Error('Invalid timestamp');
    return x;
  };
  if (value.mode !== 'fixture' || value.qualifiedSources !== 0 || value.enabledRealSources !== 0 ||
      value.confirmedAvailable !== 0 ||
      ![executions, successes, failures].every(n => Number.isSafeInteger(n) && n >= 0) ||
      successes + failures > executions || !Array.isArray(activity) || activity.length > 3 ||
      activity.length !== Math.min(executions, 3)) throw Error('Invalid fixture summary');
  const recent = activity.map(({ at, status }) => {
    if (!['healthy_available', 'healthy_no_availability', 'network_error', 'parser_error', 'unverified'].includes(status)) {
      throw Error('Invalid execution status');
    }
    return { at: timestamp(at), status: status.startsWith('healthy_') ? 'healthy_available' : status };
  });
  const check = lastCheck === null ? null : timestamp(lastCheck);
  const success = lastSuccess === null ? null : timestamp(lastSuccess);
  if ((recent[0]?.at ?? null) !== check || recent.some((row, i) => i > 0 && row.at > recent[i - 1].at) ||
      (success !== null && (check === null || success > check)) || Boolean(success) !== (successes > 0)) {
    throw Error('Inconsistent execution timestamps');
  }
  return { mode: 'fixture', executions, successes, failures, lastCheck: check, lastSuccess: success,
    startedAt: timestamp(startedAt), activity: recent, qualifiedSources: 0,
    enabledRealSources: 0, confirmedAvailable: 0, sources: [] };
}
