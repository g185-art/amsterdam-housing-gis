import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { poolFor } from '../cloud/database.js';

const { deployment } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const { slot, scheduledAt } = typeof deployment.payload === 'string'
 ? JSON.parse(deployment.payload) : deployment.payload;
assert.ok([1,2].includes(slot));
const start = Date.now();
const delay = start - Date.parse(scheduledAt);
assert.ok(delay >= 0 && delay <= 120000, 'Missed start window');
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),deployment.sha);
assert.ok(process.env.DATABASE_URL, 'Missing isolated database credential');
console.log(JSON.stringify({deployment_id:deployment.id, slot, scheduled_at:scheduledAt, delay_ms:delay}));

const result = execFileSync(process.execPath,['cloud/scheduled.js'],{
 timeout:150000, killSignal:'SIGKILL', encoding:'utf8',
 env:{
  PATH:process.env.PATH, DATABASE_URL:process.env.DATABASE_URL,
  MONITOR_TARGETS:'', LIVE_MONITORING_APPROVED:'false', MONITOR_SCHEDULED_AT:scheduledAt
 }
});
console.log(result);
assert.match(result, /"event":"scheduled_run_completed"/);
const pool = poolFor(process.env.DATABASE_URL);
try {
 const { rows:[row] } = await pool.query(`
  SELECT (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS database_oid,
         'monitor_state'::regclass::oid::text AS table_oid,
         (SELECT count(*)::int FROM monitor_state WHERE NOT enabled) AS disabled,
         (SELECT count(*)::int FROM monitor_state WHERE enabled) AS enabled,
         (SELECT count(*)::int FROM monitor_runs) AS observations
 `);
 assert.deepEqual([row.disabled,row.enabled,row.observations],[5,0,0]);
 console.log(JSON.stringify({deployment_id:deployment.id,slot,...row,wall_ms:Date.now()-start}));
} finally { await pool.end(); }
