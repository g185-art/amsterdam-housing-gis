import pg from 'pg';import fs from 'node:fs/promises';
import {emptyHistory} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
export function poolFor(url){if(!url)throw Error('DATABASE_URL is required');return new pg.Pool({connectionString:url,max:8,connectionTimeoutMillis:10000});}
export async function migrate(pool){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SELECT pg_advisory_xact_lock(hashtext('housing-cloud-schema'))");await c.query(await fs.readFile(new URL('./migrations/001_initial.sql',import.meta.url),'utf8'));await c.query(await fs.readFile(new URL('./migrations/002_email.sql',import.meta.url),'utf8'));await c.query(await fs.readFile(new URL('./migrations/003_email_runtime.sql',import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
export async function seed(pool,targets){
 const {buildings}=JSON.parse(await fs.readFile(new URL('../data/processed/student_housing_buildings.json',import.meta.url)));
 const c=await pool.connect();try{await c.query('BEGIN');for(const t of targets){const b=buildings.find(b=>b.id===t.adapter.building_id);if(!b)throw Error('Missing canonical building: '+t.id);
 await c.query('INSERT INTO buildings VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=excluded.data',[b.id,b.provider,b]);
 for(const type of b.room_types || []){const id=type.provider_room_type_id?b.id+':type:'+type.provider_room_type_id:type.id;await c.query('INSERT INTO room_types VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET data=excluded.data',[id,b.id,type.provider_room_type_id,type]);}
 await c.query(`INSERT INTO monitor_state(target_id,building_id,enabled,status,history,interval_ms) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(target_id) DO UPDATE SET enabled=excluded.enabled,interval_ms=excluded.interval_ms,status=CASE WHEN NOT excluded.enabled THEN 'disabled' WHEN NOT monitor_state.enabled THEN 'unverified' ELSE monitor_state.status END,next_check_at=CASE WHEN excluded.enabled AND NOT monitor_state.enabled THEN NULL ELSE monitor_state.next_check_at END`,[t.id,b.id,t.enabled,t.enabled?'unverified':'disabled',emptyHistory(t.id),t.interval]);
 }await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
