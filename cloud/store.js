import {readRuntimeProvenance} from './runtime-provenance.js';
import {isProductionCollector} from './transport.js';
import {enqueueCommittedEvents} from './email-outbox.js';
import {refreshDelay} from './refresh-policy.js';
import {randomUUID} from 'node:crypto';
import {reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
import {diagnostics} from '../outputs/Amsterdam-Housing-Watch/monitoring/diagnostics.js';
export function classify(result){
 if(result.error==='verification')return 'unverified';
 if(['network','request'].includes(result.error))return 'network_error';
 if(result.error||!Array.isArray(result.plans)||!result.plans.length)return 'parser_error';
 if(result.requests?.some(r=>r.success===false))return result.requests.some(r=>r.success===false&&r.http_status>=200&&r.http_status<300)?'parser_error':'network_error';
 if(result.partial||result.plans.some(p=>p.status==='unknown'))return 'unverified';
 return result.plans.some(p=>p.status==='available')?'healthy_available':'healthy_no_availability';
}
export async function saveRun(client,target,result,at=new Date(),collector=null){
 let status=classify(result),rows=[];
 try{if(!result.error)rows=result.plans.map(p=>target.adapter.normalize(p,at));const ids=new Set(rows.map(l=>l.listing_id));if(ids.size!==rows.length)throw Error('duplicate');}
 catch{status='parser_error';result={error:'structure',message:'Invalid normalized listing',plans:[]};rows=[];}
 const healthy=status.startsWith('healthy_'),runId=randomUUID();
 await client.query('BEGIN');
 try{
 const {rows:[current]}=await client.query('SELECT history FROM monitor_state WHERE target_id=$1 FOR UPDATE',[target.id]);
 const {rows:previousRuns}=await client.query('SELECT status FROM monitor_runs WHERE target_id=$1 ORDER BY checked_at DESC,id DESC LIMIT 8',[target.id]);
 const observed_at=at.toISOString();
 // An incomplete/error batch can describe diagnostics, never a market transition.
 const reduced=reduceObservation(current.history,{provider:target.id,observed_at,listings:healthy?rows:[],track_catalog:true,error:result.error || (!healthy?'structure':null),complete_unit_types:healthy?(result.complete_unit_types || []):[],max_gap_ms:target.interval*2.5});
 await client.query('INSERT INTO monitor_runs VALUES($1,$2,$3,$4,$5)',[runId,target.id,at,status,diagnostics(result,at.getTime())]);
 for(const record of Object.values(reduced.state.listings)){
 const l=record.listing,typeId=l.room_type_id?l.building_id+':type:'+l.room_type_id:null;
 if(typeId)await client.query(`INSERT INTO room_types VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET data=room_types.data || excluded.data`,[typeId,l.building_id,l.room_type_id,{name:l.room_type_name,source_url:l.source_url}]);
 await client.query(`INSERT INTO listings VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET data=excluded.data,last_seen_at=excluded.last_seen_at,uncertain_since=excluded.uncertain_since`,[l.listing_id,target.id,l.building_id,typeId,l,l.last_seen,record.uncertain_since]);
 if(l.last_seen===observed_at)await client.query('INSERT INTO availability_observations VALUES($1,$2,$3,$4,$5)',[runId,l.listing_id,at,l.availability_status,l]);
 }
 const runtime=await readRuntimeProvenance(client);
 for(const e of reduced.events){const events=[e];
 if(['NEW_LISTING','LISTING_RETURNED'].includes(e.type)&&e.after==='available')events.push({...e,event_id:e.event_id+':availability',type:'BECAME_AVAILABLE'});
 if(e.type==='LISTING_REMOVED')events.push({...e,event_id:e.event_id+':availability',type:'BECAME_UNAVAILABLE'});
 for(const item of events){
 const inserted=await client.query('INSERT INTO availability_events VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING RETURNING id',[item.event_id,target.id,item.listing_id,item.type,at,item]);
 if(inserted.rowCount&&['NEW_LISTING','LISTING_RETURNED'].includes(item.type)&&item.after==='available')await client.query('INSERT INTO email_event_evidence(event_id,run_id,provenance,source_url,runtime_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[item.event_id,runId,isProductionCollector(collector)&&runtime?.mode==='production'?'production':'unverified',target.adapter.url,runtime?.runtimeId??null]);
 }
 }
 const delay=refreshDelay({interval:target.interval,status,previousStatuses:previousRuns.map(r=>r.status),retryAfterMs:result.retry_after_ms});
 const next=new Date(at.getTime()+delay);
 const detail=result.message || (healthy?null:result.requests?.some(r=>!r.success)?'Some source requests failed':'Source coverage is not verified');
 await client.query(`UPDATE monitor_state SET status=$2,last_check_at=$3,last_successful_check_at=CASE WHEN $4 THEN $3 ELSE last_successful_check_at END,next_check_at=$5,last_error=$6,room_types_found=$7,listings_found=$8,history=$9 WHERE target_id=$1`,[target.id,status,at,healthy,next,detail,rows.length?rows.filter(l=>l.entity_type!=='unit').length:null,healthy?rows.filter(l=>l.entity_type==='unit').length:null,reduced.state]);
 await client.query('INSERT INTO email_latest_runs VALUES($1,$2) ON CONFLICT(target_id) DO UPDATE SET run_id=excluded.run_id',[target.id,runId]);
 await enqueueCommittedEvents(client,{runId});
 await client.query('COMMIT');return {runId,status,events:reduced.events.length};
 }catch(e){await client.query('ROLLBACK');throw e;}
}
export async function runTarget(pool,target,collector,{signal,force=false,collectorOptions={},requiredRuntimeMode}={}){
 const client=await pool.connect();let locked=false;
 try{const {rows:[r]}=await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked',['housing-monitor:'+target.id]);locked=r.locked;if(!locked)return {skipped:'locked'};
 const {rows:[state]}=await client.query('SELECT enabled,next_check_at FROM monitor_state WHERE target_id=$1',[target.id]);
 if(!state?.enabled||!force&&state.next_check_at&&new Date(state.next_check_at)>new Date())return {skipped:'not_due'};
 if(requiredRuntimeMode!==undefined){const actual=await readRuntimeProvenance(client);if(!['production','private-pilot'].includes(requiredRuntimeMode)||actual?.mode!==requiredRuntimeMode)throw Error('Acquisition database runtime mode mismatch');}
 const result=await collector.check(target,{...collectorOptions,signal});if(signal?.aborted)return {skipped:'shutdown'};
 return await saveRun(client,target,result,new Date(),collector);
 }finally{if(locked)await client.query('SELECT pg_advisory_unlock(hashtext($1))',['housing-monitor:'+target.id]).catch(()=>{});client.release();}
}
