import {createHash,randomUUID} from 'node:crypto';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {availabilityEvent} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';
import {QUALIFIED_CLOUD_TARGETS} from './v0.js';
const MAX_AGE=180000,MAX_ATTEMPTS=3,LEASE_MS=30000;
const realTransports=new WeakSet();
// Brand only the built-in provider implementation. An injected transport cannot grant production qualification.
export function registerRealEmailTransport(fn){realTransports.add(fn);return fn;}
function qualification(options){
 if(realTransports.has(options.transport)&&options.qualifiedTargets!==undefined)throw Error('Production qualification cannot be overridden');
 return options.qualifiedTargets??QUALIFIED_CLOUD_TARGETS;
}
async function evidence(client,eventId,qualifiedTargets,now){
 const {rows:[row]}=await client.query(`SELECT e.*,p.provenance,p.source_url,r.status AS run_status,r.checked_at,
 m.status AS monitor_status,m.enabled,m.last_check_at,m.last_successful_check_at,m.history,
 l.data AS listing,l.uncertain_since,l.last_seen_at FROM availability_events e
 JOIN email_event_evidence p ON p.event_id=e.id JOIN email_runtime_identity runtime ON runtime.id=1 AND runtime.mode='production' AND runtime.runtime_id=p.runtime_id JOIN email_latest_runs latest ON latest.target_id=e.target_id AND latest.run_id=p.run_id JOIN monitor_runs r ON r.id=p.run_id AND r.target_id=e.target_id
 JOIN monitor_state m ON m.target_id=e.target_id JOIN listings l ON l.id=e.listing_id AND l.target_id=e.target_id WHERE e.id=$1`,[eventId]);
 if(!row)return null;
 const target=TARGETS[row.target_id],age=now-new Date(row.observed_at).getTime();
 const record=row.history?.listings?.[row.listing_id];
 if(!qualifiedTargets.includes(row.target_id)||!target?.active||!target.monitoringSupported||target.status==='experimental'||row.provenance!=='production'||row.source_url!==target.applicationUrl||
 !row.enabled||row.monitor_status!=='healthy_available'||row.run_status!=='healthy_available'||
 !Number.isFinite(age)||age<0||age>MAX_AGE||new Date(row.checked_at).getTime()!==new Date(row.observed_at).getTime()||
 new Date(row.last_check_at).getTime()!==new Date(row.last_successful_check_at).getTime()||!Number.isFinite(new Date(row.last_check_at).getTime())||now-new Date(row.last_check_at).getTime()<0||now-new Date(row.last_check_at).getTime()>MAX_AGE||
 !['NEW_LISTING','LISTING_RETURNED'].includes(row.type)||row.data.after!=='available'||row.data.event_id!==row.id||row.data.listing_id!==row.listing_id||
 row.listing.availability_status!=='available'||row.uncertain_since||record?.uncertain_since||record?.source_missing_since||
 row.listing.building_id!==target.building_id||!record||new Date(row.listing.observed_at).getTime()!==new Date(row.last_check_at).getTime())return null;
 return row;
}
// Called in the same transaction as monitor history/events. Never accepts browser payloads.
export async function enqueueCommittedEvents(client,{runId,qualifiedTargets=QUALIFIED_CLOUD_TARGETS,now=Date.now()}={}){
 const {rows:[state]}=await client.query('SELECT data FROM email_subscription_state WHERE id=1 FOR UPDATE');
 const events=(await client.query('SELECT event_id FROM email_event_evidence WHERE run_id=$1 ORDER BY event_id',[runId])).rows;
 let added=0;
 for(const {event_id} of events){const e=await evidence(client,event_id,qualifiedTargets,now);if(!e)continue;
 const subscriptions=state.data.subscriptions.filter(s=>s.monitor_id===e.target_id&&s.verified===true&&!s.rooms?.length&&s.enabled===true&&!s.unsubscribed_at&&s.email&&Date.parse(s.subscribed_at)<=new Date(e.observed_at).getTime());
 subscriptions.sort((a,b)=>a.subscribed_at.localeCompare(b.subscribed_at)||a.subscription_id.localeCompare(b.subscription_id));
 const frozen=await client.query('INSERT INTO email_event_batches(event_id,recipient_count) VALUES($1,$2) ON CONFLICT DO NOTHING',[e.id,subscriptions.length]);if(!frozen.rowCount)continue;
 for(const s of subscriptions){const key=createHash('sha256').update(`cloud-email-v1:${e.id}:${s.subscription_id}`).digest('hex');
  const result=await client.query(`INSERT INTO email_outbox(event_id,subscription_id,target_id,subscribed_at,expires_at,idempotency_key,payload) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(event_id,subscription_id) DO NOTHING`,[e.id,s.subscription_id,e.target_id,s.subscribed_at,new Date(new Date(e.observed_at).getTime()+MAX_AGE),key,{...availabilityEvent(e.listing,e.target_id,new Date(e.observed_at).toISOString()),id:e.id,monitor_id:e.target_id}]);added+=result.rowCount;
 }
 }
 return added;
}
async function consumeBudget(client,now,dailyLimit,monthlyLimit){
 const stamp=new Date(now).toISOString();
 // Fixed lock order makes the pair one atomic reservation across all workers.
 const buckets=[['day',stamp.slice(0,10),dailyLimit],['month',stamp.slice(0,7),monthlyLimit]];
 for(const [period,bucket] of buckets)await client.query('INSERT INTO email_budgets(period,bucket) VALUES($1,$2) ON CONFLICT DO NOTHING',[period,bucket]);
 const rows=[];for(const [period,bucket,limit] of buckets){const {rows:[r]}=await client.query('SELECT used FROM email_budgets WHERE period=$1 AND bucket=$2 FOR UPDATE',[period,bucket]);rows.push([period,bucket,limit,r.used]);}
 if(rows.some(([, ,limit,used])=>used>=limit))return false;
 for(const [period,bucket] of rows)await client.query('UPDATE email_budgets SET used=used+1 WHERE period=$1 AND bucket=$2',[period,bucket]);return true;
}
export async function dispatchOne(pool,options={}){
 if(options.enabled!==true)return {status:'disabled'};
 const qualifiedTargets=qualification(options),now=options.now??Date.now();
 const {dailyLimit=0,monthlyLimit=0,transport}=options;
 if(typeof transport!=='function'||![dailyLimit,monthlyLimit].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Invalid Email worker configuration');
 const client=await pool.connect();let locked=false,lockName=null,inTransaction=false;
 try{
  await client.query('BEGIN');inTransaction=true;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('housing-email-claim'))");
  // Claim briefly; independent targets need not wait for another target's provider request.
  const {rows:candidates}=await client.query(`SELECT * FROM email_outbox WHERE id IN (
    SELECT DISTINCT ON (target_id) id FROM email_outbox WHERE
     (status IN ('pending','retry') AND next_attempt_at<=$1 OR status='sending' AND lease_until<=$1)
     ORDER BY target_id,created_at,subscribed_at,subscription_id,id
   ) ORDER BY created_at,subscribed_at,subscription_id,id FOR UPDATE SKIP LOCKED`,[new Date(now)]);
  let job;
  for(const candidate of candidates){const name='housing-email-target:'+candidate.target_id;
   const result=await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked',[name]);
   if(result.rows[0].locked){job=candidate;locked=true;lockName=name;break;}
  }
  if(!job){await client.query('COMMIT');inTransaction=false;return {status:candidates.length?'busy':'idle'};}
  const terminal=async(status,code)=>{await client.query('UPDATE email_outbox SET status=$2,last_code=$3,lease_until=NULL,lease_token=NULL WHERE id=$1',[job.id,status,code]);await client.query('COMMIT');inTransaction=false;return {status,id:job.id};};
  if(job.attempts>=MAX_ATTEMPTS||new Date(job.expires_at).getTime()<=now)return await terminal('failed','attempt_or_age_limit');
  const {rows:[state]}=await client.query('SELECT data FROM email_subscription_state WHERE id=1 FOR UPDATE');
  const subscription=state.data.subscriptions.find(s=>s.subscription_id===job.subscription_id&&s.monitor_id===job.target_id&&s.verified===true&&!s.rooms?.length&&s.enabled===true&&!s.unsubscribed_at&&s.email);
  if(!job.payload||!subscription||!await evidence(client,job.event_id,qualifiedTargets,now))return await terminal('skipped','ineligible');
  if(!await consumeBudget(client,now,dailyLimit,monthlyLimit))return await terminal('budget_exhausted','budget_limit');
  const lease=randomUUID();
  await client.query("UPDATE email_outbox SET status='sending',attempts=attempts+1,lease_until=$2,lease_token=$3 WHERE id=$1",[job.id,new Date(now+LEASE_MS),lease]);
  await client.query('COMMIT');inTransaction=false;
  // Final authorization has a short preference lock. Requests authorized before a concurrent unsubscribe may already be in flight.
  await client.query('BEGIN');inTransaction=true;
  const {rows:[current]}=await client.query('SELECT data FROM email_subscription_state WHERE id=1 FOR UPDATE');
  const recipient=current.data.subscriptions.find(s=>s.subscription_id===job.subscription_id&&s.monitor_id===job.target_id&&s.verified===true&&!s.rooms?.length&&s.enabled===true&&!s.unsubscribed_at&&s.email);
  const e=await evidence(client,job.event_id,qualifiedTargets,options.now??Date.now());
  await client.query('COMMIT');inTransaction=false;
  let outcome;
  if(!recipient||!e)outcome={status:'skipped',code:'ineligible'};
  else{
   const event=structuredClone(job.payload);
   try{outcome=await transport(event,recipient,job.idempotency_key);}
   catch{outcome={status:'uncertain',code:'transport_outcome_unknown'};}
  }
  if(!['accepted','retry','failed','uncertain','skipped'].includes(outcome?.status))outcome={status:'uncertain',code:'invalid_transport_receipt'};
  if(outcome.status==='accepted'&&(typeof outcome.id!=='string'||!outcome.id))outcome={status:'uncertain',code:'missing_receipt'};
  const attempt=job.attempts+1,next=now+Math.min(60000,1000*2**attempt);
  if(outcome.status==='retry'&&(attempt>=MAX_ATTEMPTS||next>=new Date(job.expires_at).getTime()))outcome={status:'failed',code:'attempt_or_age_limit'};
  // Persist only a fenced completion, without keeping a transaction open across provider I/O.
  await client.query('BEGIN');inTransaction=true;
  const updated=await client.query(`UPDATE email_outbox SET status=$3,next_attempt_at=$4,lease_until=NULL,lease_token=NULL,receipt_id=$5,last_code=$6 WHERE id=$1 AND lease_token=$2`,[job.id,lease,outcome.status,new Date(next),outcome.status==='accepted'?outcome.id:null,/^[a-zA-Z0-9_]{1,64}$/.test(outcome.code||'')?outcome.code:null]);
  if(updated.rowCount!==1)throw Error('Email lease lost');
  await client.query('COMMIT');inTransaction=false;return {status:outcome.status,id:job.id};
 }catch(error){if(inTransaction)await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally{if(locked)await client.query('SELECT pg_advisory_unlock(hashtext($1))',[lockName]).catch(()=>{});client.release();}
}

// Shared by verification and availability. Reservations are never refunded after uncertain I/O.
export async function reserveEmailBudget(pool,{dailyLimit,monthlyLimit},now=Date.now()){
 if(![dailyLimit,monthlyLimit].every(v=>Number.isSafeInteger(v)&&v>0))return false;
 const client=await pool.connect();try{await client.query('BEGIN');const ok=await consumeBudget(client,now,dailyLimit,monthlyLimit);await client.query('COMMIT');return ok;}
 catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
