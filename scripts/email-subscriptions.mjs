import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {enqueueCurrent} from '../cloud/extension-alerts.js';
import {validateRooms} from '../outputs/Amsterdam-Housing-Watch/notifications/focus.js';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
export const subscriptionTargets=Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported).map(t=>({monitor_id:t.id,building_id:t.building_id,name:t.name}));
const validTarget=id=>subscriptionTargets.some(t=>t.monitor_id===id);
const hash=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
export const emailAddress=value=>{
 if(typeof value!=='string'||value.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))throw Error('Invalid email');
 return value.trim().toLowerCase();
};
// One relay process owns this file. Atomic replacement + serialization protect local concurrent requests.
export class SubscriptionStore{
 constructor(path,{now=Date.now,privateAlpha=false}={}){this.privateAlpha=privateAlpha;this.path=path;this.now=now;this.queue=Promise.resolve();}
 transact(fn){
  const task=this.queue.then(async()=>{
   let db;try{db=JSON.parse(await readFile(this.path,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;db={version:1,subscriptions:[],challenges:[],sessions:[],batches:{}};}
   if(db.version!==1)throw Error('Unsupported subscription store');
   const before=JSON.stringify(db);
   const result=await fn(db);
   if(JSON.stringify(db)===before)return structuredClone(result);
   await mkdir(dirname(this.path),{recursive:true,mode:0o700});
   const temp=this.path+'.tmp';await writeFile(temp,JSON.stringify(db),{mode:0o600});await rename(temp,this.path);
   return structuredClone(result);
  });this.queue=task.catch(()=>{});return task;
 }
 challenge(input,monitor_ids=[]){return this.transact(db=>{
  if(!Array.isArray(monitor_ids)||monitor_ids.length>subscriptionTargets.length||!monitor_ids.every(validTarget))throw Error('Invalid targets');
  const email=emailAddress(input),now=this.now();
  db.challenges=db.challenges.filter(c=>c.expires>now);db.sessions=db.sessions.filter(s=>s.expires>now);
  db.verificationRequests=(db.verificationRequests||[]).filter(c=>now-c.created<3600000);
  if(db.verificationRequests.some(c=>c.email===email&&now-c.created<60000))throw Error('Wait one minute before requesting another link');
  if(db.verificationRequests.length>=100)throw Error('Verification rate limit');
  db.verificationRequests.push({email,created:now});
  const secret=token();db.challenges=db.challenges.filter(c=>c.email!==email);
  db.challenges.push({email,monitor_ids:[...new Set(monitor_ids)],hash:hash(secret),created:now,expires:now+15*60000});return {email,token:secret};
 });}
 verify(secret){return this.transact(db=>{
  if(typeof secret!=='string')throw Error('Invalid verification');
  const i=db.challenges.findIndex(c=>c.hash===hash(secret)&&c.expires>this.now());if(i<0)throw Error('Invalid or expired verification');
  const [challenge]=db.challenges.splice(i,1),session=token();
  for(const id of challenge.monitor_ids || [])this.insert(db,challenge.email,id);
  db.sessions.push({hash:hash(session),email:challenge.email,expires:this.now()+7*86400000});return session;
 });}
 owner(db,session){
  if(typeof session!=='string')throw Error('Email verification required');
  const record=db.sessions.find(s=>s.hash===hash(session)&&s.expires>this.now());if(!record)throw Error('Email verification required');return record.email;
 }
 list(session){return this.transact(db=>{const email=this.owner(db,session);return db.subscriptions.filter(s=>s.email===email&&!s.unsubscribed_at);});}
 subscribe(session,monitor_id,rooms){return this.transact(db=>this.insert(db,this.owner(db,session),monitor_id,rooms));}
 insert(db,email,monitor_id,rooms){
  if(!validTarget(monitor_id)||this.privateAlpha&&TARGETS[monitor_id].status==='experimental')throw Error('Invalid target');
  const existing=db.subscriptions.find(s=>s.email===email&&s.monitor_id===monitor_id&&!s.unsubscribed_at);if(existing)return existing;
  const latest=Math.max(0,...db.subscriptions.filter(s=>s.monitor_id===monitor_id).map(s=>Date.parse(s.subscribed_at)));
  const at=new Date(Math.max(this.now(),latest+1)).toISOString(),record={subscription_id:randomUUID(),email,monitor_id,subscribed_at:at,verified:true,enabled:true,created_at:at,updated_at:at,unsubscribed_at:null};
  if(rooms!==undefined)record.rooms=validateRooms(monitor_id,rooms);
  db.subscriptions.push(record);enqueueCurrent(db,record,this.now());return record;
 }
 update(session,id,enabled,rooms){return this.transact(db=>{
  const email=this.owner(db,session),s=db.subscriptions.find(s=>s.subscription_id===id&&s.email===email&&!s.unsubscribed_at);
  if(!s||typeof enabled!=='boolean')throw Error('Invalid subscription');if(rooms!==undefined)s.rooms=validateRooms(s.monitor_id,rooms);
  s.enabled=enabled;s.updated_at=new Date(this.now()).toISOString();return s;
 });}
 unsubscribe(session,id){return this.transact(db=>{
  const email=this.owner(db,session),s=db.subscriptions.find(s=>s.subscription_id===id&&s.email===email&&!s.unsubscribed_at);
  if(!s)throw Error('Invalid subscription');s.enabled=false;s.unsubscribed_at=s.updated_at=new Date(this.now()).toISOString();return {ok:true};
 });}
 ordered(db,target){return db.subscriptions.filter(s=>s.monitor_id===target&&s.verified===true&&s.enabled===true&&!s.unsubscribed_at).sort((a,b)=>a.subscribed_at.localeCompare(b.subscribed_at)||a.subscription_id.localeCompare(b.subscription_id));}
 async catalog(){
  const rooms=await this.transact(db=>db.alerts?.rooms||[]);
  return subscriptionTargets.map(t=>({...t,unavailable:this.privateAlpha&&TARGETS[t.monitor_id].status==='experimental',rooms:rooms.filter(r=>r.building_id===t.building_id)}));
 }
 matching(target){return this.transact(db=>this.ordered(db,target));}
}
export function validateSubscriptionEvent(event){
 const age=Date.now()-Date.parse(event?.detectedAt);
 if(!event||event.type!=='AVAILABILITY_DETECTED'||event.availability!=='available'||event.error||!Number.isFinite(age)||age<0||age>180000||typeof event.id!=='string'||!event.id||!validTarget(event.monitor_id))throw Error('Invalid or stale availability event');
}
export class SubscriptionDispatcher{
 constructor(store,{send,streamId}){if(!streamId)throw Error('Missing stream ID');this.store=store;this.deliver=send;this.streamId=streamId;this.queues=new Map();}
 send(event){
  try{validateSubscriptionEvent(event);}catch(e){return Promise.reject(e);}
  const target=event.monitor_id;
  const task=(this.queues.get(target)||Promise.resolve()).then(async()=>{
   const key=hash(`${this.streamId}:${target}:${event.id}`);
   const batch=await this.store.transact(db=>{
    if(db.batches[key]){const b=db.batches[key],empty=b.status==='finished'&&!b.receipts.length;return {duplicate:true,accepted:b.status==='finished'&&b.receipts.length>0&&b.receipts.every(r=>r.accepted===true),status:empty?'skipped':b.status,reason:empty?'no_recipients':null,count:b.receipts.length};}
    const subscriptions=this.store.ordered(db,target).filter(s=>!s.rooms?.length&&Date.parse(s.subscribed_at)<=Date.parse(event.detectedAt));
    db.batches[key]={event_id:event.id,monitor_id:target,subscriptions:subscriptions.map(s=>s.subscription_id),status:'pending',receipts:[]};return subscriptions;
   });
   if(batch.duplicate)return {...batch,id:key};
   const receipts=[];
   for(const subscription of batch){
    // Recheck enabled/unsubscribed status immediately before each dispatch.
    const current=(await this.store.matching(target)).find(s=>s.subscription_id===subscription.subscription_id);
    if(!current||current.rooms?.length)continue;
    try{validateSubscriptionEvent(event);receipts.push({subscription_id:current.subscription_id,...await this.deliver(event,current)});}
    catch{receipts.push({subscription_id:current.subscription_id,accepted:false});}
   }
   await this.store.transact(db=>{db.batches[key].status='finished';db.batches[key].receipts=receipts;return null;});
   return {accepted:receipts.length>0&&receipts.every(r=>r.accepted===true),status:receipts.length?'finished':'skipped',reason:receipts.length?null:'no_recipients',id:key,count:receipts.length};
  });this.queues.set(target,task.catch(()=>{}));return task;
 }
}
