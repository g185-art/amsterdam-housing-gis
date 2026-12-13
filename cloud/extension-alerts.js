// Private Alpha evidence. Only the loopback receiver calls ingest, never the public portal.
import {recordChecks} from './ourdomain-health.js';
import {createHash} from 'node:crypto';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {matchesFocus} from '../outputs/Amsterdam-Housing-Watch/notifications/focus.js';
import {freshMonitor,validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const ttl=180000;
const digest=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const eligible=(s,row)=>s?.verified===true&&s.email&&!s.unsubscribed_at&&
  s.monitor_id===row.target&&matchesFocus(s,row.room);

export function enqueueCurrent(db,s,now){
 const state=db.alerts;
 if(!state)return;
 const pending=[];
 for(const row of state.current){
  if(!eligible(s,row)||row.status!=='available'||row.until<=now)continue;
  const key=digest([s.subscription_id,row.opening]);
  if(state.seen[key])continue;
  const initial=Date.parse(s.subscribed_at)>=row.openedAt;
  const expires=Math.min(row.until,(initial?Date.parse(s.subscribed_at):row.openedAt)+ttl);
  if(expires<=now)continue;
  state.seen[key]=(initial?Date.parse(s.subscribed_at):row.openedAt)+ttl;
  pending.push({listing:row.listing,opening:row.opening,expires,initial});
 }
 if(pending.length)state.jobs.push({subscriber:s.subscription_id,pending,attempts:0,next:now});
}

function project(snapshot,now){
 validateSnapshot(snapshot);
 const openings=new Map();
 for(const e of snapshot.history){
  if(!['NEW_LISTING','LISTING_RETURNED'].includes(e.type)||e.after!=='available')continue;
  if(!openings.has(e.listing_id)||openings.get(e.listing_id).sequence<e.sequence)openings.set(e.listing_id,e);
 }
 const current=[];
 for(const l of snapshot.listings){
  const m=snapshot.monitorStatus.find(x=>x.monitor_id===l.monitor_id);
  const t=TARGETS[l.monitor_id],event=openings.get(l.listing_id);
  if(!t?.active||!m||m.source_url!==t.applicationUrl||m.building_id!==t.building_id||
     l.building_id!==t.building_id||l.provider!==t.provider||!event||
     event.monitor_id!==t.id||event.room_type_id!==l.room_type_id||event.building_id!==t.building_id)continue;
  const openedAt=Date.parse(event.observed_at),observed=Date.parse(l.observed_at);
  if(!(openedAt<=observed&&observed<=now))continue;
  const until=Math.min(observed+ttl,Date.parse(m.last_success)+Math.min(ttl,m.freshness_threshold_ms));
  const valid=t.status!=='experimental'&&m.status==='VERIFIED'&&freshMonitor(m,now)&&
    l.observation_fresh&&until>now;
  const status=!valid?'unknown':l.current_available&&l.availability_status==='available'?'available':
    l.availability_status==='unavailable'?'closed':'unknown';
  const opening=digest([t.id,l.listing_id,event.event_id,openedAt]);
  current.push({opening,listing:l.listing_id,target:t.id,room:l.room_type_id,status,openedAt,observed,until});
 }
 return current;
}

export function ingest(store,snapshot){
 const now=store.now(),current=project(snapshot,now);
 return store.transact(db=>{
  recordChecks(db,snapshot,now);
  const state=db.alerts??={seen:{},jobs:[],receipts:[],times:{}};
  for(const m of snapshot.monitorStatus){
   const at=Date.parse(m.evaluated_at);
   if(!Object.hasOwn(TARGETS,m.monitor_id))throw Error('Unknown source');
   if(!Number.isFinite(at)||at>now||at<(state.times[m.monitor_id]||0))throw Error('Out of order export');
   state.times[m.monitor_id]=at;
  }
  for(const row of current){
   const prior=state.current?.find(r=>r.listing===row.listing);
   if(prior&&row.observed<prior.observed)throw Error('Out of order observation');
  }
  state.current=current;
  state.rooms=snapshot.roomTypes.map(({building_id,room_type_id,name})=>({building_id,room_type_id,name}));
  for(const [key,until] of Object.entries(state.seen))if(until<=now)delete state.seen[key];
  for(const s of db.subscriptions)enqueueCurrent(db,s,now);
  if(state.jobs.length>10000)throw Error('Alert queue full');
  return state.jobs.length;
 });
}

// Reserve before I/O. A lost receipt stays uncertain, never automatically replayed.
export async function dispatchAlert(store,transport,reserve=()=>true){
 const task=await store.transact(db=>{
  const state=db.alerts,now=store.now();
  const i=state?.jobs.findIndex(j=>j.next<=now);
  if(i==null||i<0)return null;
  const [job]=state.jobs.splice(i,1);
  const s=db.subscriptions.find(x=>x.subscription_id===job.subscriber);
  const ready=[],wait=[];
  for(const p of job.pending){
   const row=state.current.find(r=>r.opening===p.opening);
   if(p.expires<=now||!s?.enabled||s.unsubscribed_at)continue;
   if(!row){
    if(!state.current.some(r=>r.listing===p.listing))wait.push(p);
    continue;
   }
   if(!eligible(s,row)||row.status==='closed')continue;
   if(row.status==='unknown'||row.until<=now)wait.push(p);
   else ready.push({...p,room:row.room,observed:row.observed});
  }
  if(wait.length)state.jobs.push({...job,pending:wait,next:now+5000});
  if(!ready.length){
   if(!wait.length)state.receipts.push({status:'skipped',at:now,reason:'expired_closed_or_ineligible'});
   state.receipts=state.receipts.slice(-1000);
   return {status:wait.length?'waiting':'skipped'};
  }
  const id=digest([job.subscriber,ready.map(p=>p.opening).sort()]);
  if(reserve(db,now,'alert')!==true){
   state.receipts.push({id,status:'skipped',at:now,reason:'budget_exhausted'});
   state.receipts=state.receipts.slice(-1000);
   return {status:'budget_exhausted'};
  }
  state.receipts.push({id,status:'uncertain',at:now});
  state.receipts=state.receipts.slice(-1000);
  const t=TARGETS[s.monitor_id];
  const labels=ready.map(p=>state.rooms.find(r=>r.room_type_id===p.room)?.name).filter(Boolean);
  return {id,job:{...job,pending:ready},recipient:{email:s.email},event:{
   type:ready.every(p=>p.initial)?'CURRENT_AVAILABILITY':'AVAILABILITY_DETECTED',
   provider:t.provider,property:t.name,roomType:[...new Set(labels)].join(', '),
   applicationUrl:t.applicationUrl,availability:'available',
   detectedAt:new Date(Math.min(...ready.map(p=>p.observed))).toISOString()}};
 });
 if(!task?.id)return task?.status||'idle';
 let result;
 try{result=await transport(task.event,task.recipient,task.id);}catch{return 'uncertain';}
 return store.transact(db=>{
  const receipt=db.alerts.receipts.find(r=>r.id===task.id&&r.status==='uncertain');
  if(!receipt)return 'uncertain';
  if(result?.status==='retry'&&task.job.attempts<3){
   const attempts=task.job.attempts+1;
   db.alerts.jobs.push({...task.job,attempts,next:store.now()+1000*2**attempts});
   receipt.status='retry';
  }else if(result?.status==='accepted'&&result.id)receipt.status='accepted';
  else if(result?.status==='simulated')receipt.status='simulated';
  else if(['retry','failed'].includes(result?.status))receipt.status='failed';
  return receipt.status;
 });
}
