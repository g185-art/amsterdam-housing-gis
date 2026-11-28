const maxWindow = 120 * 60 * 1000;
const minInterval = 30 * 60 * 1000;

export function pilotAuthorization(env, active, urls, now = Date.now()) {
 const start = Date.parse(env.PILOT_APPROVAL_STARTS_AT ?? '');
 const end = Date.parse(env.MONITOR_APPROVAL_EXPIRES_AT ?? '');
 if (!Number.isFinite(start) || !Number.isFinite(end) || now < start || now >= end ||
     end - start > maxWindow) throw Error('Private pilot requires a current window of at most two hours');
 if (active.length !== 1 || urls.size !== 1 || active[0].interval < minInterval ||
     ![undefined,'1'].includes(env.MONITOR_REQUEST_LIMIT) ||
     ![undefined,'1'].includes(env.MONITOR_JOB_REQUEST_LIMIT) ||
     ![undefined,'120'].includes(env.MONITOR_JOB_TIMEOUT_SECONDS)) {
  throw Error('Private pilot requires one source, one GET, 30 minute spacing and a 120 second timeout');
 }
 return {start: new Date(start), end: new Date(end), url: [...urls][0]};
}

// The scheduled advisory lock spans reservation, collection and completion.
// A failed or interrupted attempt remains reserved and blocks the window.
export async function openPilotWindow(client, window) {
 await client.query(`CREATE TABLE IF NOT EXISTS private_pilot_attempts (
   window_start timestamptz NOT NULL, source_url text NOT NULL,
   attempted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
   completed_healthy boolean NOT NULL DEFAULT false,
   PRIMARY KEY (attempted_at)
 )`);
 return {
  async reserve() {
   const {rows:[attempt]} = await client.query(`INSERT INTO private_pilot_attempts(window_start, source_url)
    SELECT $1, $2 WHERE clock_timestamp() >= $1 AND clock_timestamp() < $3
      AND (SELECT count(*) FROM private_pilot_attempts WHERE window_start=$1) < 3
      AND NOT EXISTS (SELECT 1 FROM private_pilot_attempts WHERE
        attempted_at > clock_timestamp() - interval '30 minutes'
        OR (window_start=$1 AND (NOT completed_healthy OR source_url<>$2)))
    RETURNING attempted_at::text AS attempted_at`, [window.start, window.url, window.end]);
   return attempt;
  },
  async complete(attempt) {
   await client.query(`UPDATE private_pilot_attempts SET completed_healthy=true
    WHERE attempted_at=$1 AND window_start=$2`, [attempt.attempted_at, window.start]);
  },
 };
}
