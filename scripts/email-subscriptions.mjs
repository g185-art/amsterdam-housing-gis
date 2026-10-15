import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomBytes,randomUUID,randomInt,createHash,timingSafeEqual} from 'node:crypto';
import {normalizeWhatsAppNumber} from './whatsapp-phone.mjs';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
export const subscriptionTargets=Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported).map(t=>({monitor_id:t.id,building_id:t.building_id,name:t.name}));
const validTarget=id=>subscriptionTargets.some(t=>t.monitor_id===id);
const hash=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const emailAddress=value=>{
 if(typeof value!=='string'||value.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))throw Error('Invalid email');
 return value.trim().toLowerCase();
};
// One relay process owns this file. Atomic replacement + serialization protect local concurrent requests.
export class SubscriptionStore{
 constructor(path,{now=Date.now}={}){this.path=path;this.now=now;this.queue=Promise.resolve();}
 transact(fn){
  const task=this.queue.then(async()=>{
   let db;try{db=JSON.parse(await readFile(this.path,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;db={version:1,subscriptions:[],challenges:[],sessions:[],batches:{}};}
   if(db.version!==1)throw Error('Unsupported subscription store');
   const result=await fn(db);
   await mkdir(dirname(this.path),{recursive:true,mode:0o700});
   const temp=this.path+'.tmp';await writeFile(temp,JSON.stringify(db),{mode:0o600});await rename(temp,this.path);
   return structuredClone(result);
  });this.queue=task.catch(()=>{});return task;
 }
 challenge(input,monitor_ids=[]){return this.transact(db=>{
  if(!Array.isArray(monitor_ids)||monitor_ids.length>subscriptionTargets.length||!monitor_ids.every(validTarget))throw Error('Invalid targets');
  const email=emailAddress(input),now=this.now();
  db.challenges=db.challenges.filter(c=>c.expires>now);db.sessions=db.sessions.filter(s=>s.expires>now);
  if(db.challenges.some(c=>c.email===email&&now-c.created<60000))throw Error('Wait one minute before requesting another link');
  if(db.challenges.filter(c=>now-c.created<3600000).length>=100)throw Error('Verification rate limit');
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
 subscribe(session,monitor_id,preferences){return this.transact(db=>{
  const email=this.owner(db,session),s=this.insert(db,email,monitor_id);
  return preferences===undefined?s:this.applyPreferences(db,email,s,preferences);
 });}
 insert(db,email,monitor_id){
  if(!validTarget(monitor_id))throw Error('Invalid target');
  const existing=db.subscriptions.find(s=>s.email===email&&s.monitor_id===monitor_id&&!s.unsubscribed_at);if(existing)return existing;
  const latest=Math.max(0,...db.subscriptions.filter(s=>s.monitor_id===monitor_id).map(s=>Date.parse(s.subscribed_at)));
  const at=new Date(Math.max(this.now(),latest+1)).toISOString(),record={subscription_id:randomUUID(),email,monitor_id,subscribed_at:at,verified:true,enabled:true,created_at:at,updated_at:at,unsubscribed_at:null};
  db.subscriptions.push(record);return record;
 }
 update(session,id,enabled){return this.transact(db=>{
  const email=this.owner(db,session),s=db.subscriptions.find(s=>s.subscription_id===id&&s.email===email&&!s.unsubscribed_at);
  if(!s||typeof enabled!=='boolean')throw Error('Invalid subscription');s.enabled=enabled;s.updated_at=new Date(this.now()).toISOString();return s;
 });}
 unsubscribe(session,id){return this.transact(db=>{
  const email=this.owner(db,session),s=db.subscriptions.find(s=>s.subscription_id===id&&s.email===email&&!s.unsubscribed_at);
  if(!s)throw Error('Invalid subscription');s.enabled=false;s.unsubscribed_at=s.updated_at=new Date(this.now()).toISOString();return {ok:true};
 });}
 challengeWhatsApp(session,input,consent){return this.transact(db=>{
  const email=this.owner(db,session),number=normalizeWhatsAppNumber(input),now=this.now();
  if(consent!==true)throw Error('WhatsApp opt-in required');
  db.phone_challenges=(db.phone_challenges||[]).filter(c=>now-c.created<3600000);
  if(db.phone_challenges.some(c=>(c.email===email||c.number===number)&&now-c.created<60000)||db.phone_challenges.filter(c=>c.email===email||c.number===number).length>=5)throw Error('Phone verification rate limit');
  if((db.whatsapp_verifications||[]).some(p=>p.number===number&&p.email!==email))throw Error('Phone already linked to another verified email');
  const code=String(randomInt(100000,1000000)),salt=token();
  db.phone_challenges.push({email,number,salt,hash:hash(`${salt}:${code}`),created:now,expires:now+10*60000,attempts:0,opted_in_at:new Date(now).toISOString()});
  return {number,code};
 });}
 verifyWhatsApp(session,input,code){return this.transact(db=>{
  const email=this.owner(db,session),number=normalizeWhatsAppNumber(input),now=this.now();
  const challenge=(db.phone_challenges||[]).findLast(c=>c.email===email&&c.number===number);
  if(!challenge||challenge.used||challenge.expires<=now||challenge.attempts>=5)return {error:true};
  challenge.attempts++;
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||!timingSafeEqual(Buffer.from(challenge.hash,'hex'),Buffer.from(hash(`${challenge.salt}:${code}`),'hex')))return {error:true};
  if((db.whatsapp_verifications||[]).some(p=>p.number===number&&p.email!==email))return {error:true};
  challenge.used=true;
  const proof={email,number,verified_at:new Date(now).toISOString(),opted_in_at:challenge.opted_in_at};
  db.whatsapp_verifications=(db.whatsapp_verifications||[]).filter(p=>p.email!==email);db.whatsapp_verifications.push(proof);
  // Changing the verified phone never silently transfers existing subscriptions.
  for(const s of db.subscriptions)if(s.email===email&&s.whatsapp_number!==number)s.whatsapp_enabled=false;
  return {number,verified_at:proof.verified_at};
 }).then(result=>{if(result.error)throw Error('Invalid or expired phone verification');return result;});}
 whatsappIdentity(session){return this.transact(db=>{
  const email=this.owner(db,session),proof=(db.whatsapp_verifications||[]).find(p=>p.email===email);
  return proof?{number:proof.number,verified_at:proof.verified_at}:null;
 });}
 preferences(session,id,settings){return this.transact(db=>{
  const email=this.owner(db,session),s=db.subscriptions.find(s=>s.subscription_id===id&&s.email===email&&!s.unsubscribed_at);
  return this.applyPreferences(db,email,s,settings);
 });}
 applyPreferences(db,email,s,settings){
  if(!s||!settings||typeof settings.email_enabled!=='boolean'||typeof settings.whatsapp_enabled!=='boolean')throw Error('Invalid channel preferences');
  if(settings.whatsapp_enabled){
   const number=normalizeWhatsAppNumber(settings.whatsapp_number),proof=(db.whatsapp_verifications||[]).find(p=>p.email===email&&p.number===number);
   if(settings.whatsapp_consent!==true||!proof)throw Error('Verified WhatsApp opt-in required');
   s.whatsapp_number=number;s.whatsapp_verified_at=proof.verified_at;s.whatsapp_opted_in_at=proof.opted_in_at;
  }
  s.email_enabled=settings.email_enabled;s.whatsapp_enabled=settings.whatsapp_enabled;
  s.updated_at=new Date(this.now()).toISOString();return s;
 }
 ordered(db,target,channel='email'){
  if(!['email','whatsapp'].includes(channel))throw Error('Unknown notification channel');
  return db.subscriptions.filter(s=>s.monitor_id===target&&s.verified===true&&s.enabled===true&&!s.unsubscribed_at&&
   (channel==='email'?s.email_enabled!==false:s.whatsapp_enabled===true&&!!s.whatsapp_opted_in_at&&!!s.whatsapp_verified_at&&
    (db.whatsapp_verifications||[]).some(p=>p.email===s.email&&p.number===s.whatsapp_number)))
   .sort((a,b)=>a.subscribed_at.localeCompare(b.subscribed_at)||a.subscription_id.localeCompare(b.subscription_id));
 }
 matching(target,channel='email'){return this.transact(db=>this.ordered(db,target,channel));}
}
export function validateSubscriptionEvent(event){
 const age=Date.now()-Date.parse(event?.detectedAt);
 if(!event||event.type!=='AVAILABILITY_DETECTED'||event.availability!=='available'||event.error||!Number.isFinite(age)||age<0||age>180000||typeof event.id!=='string'||!event.id||!validTarget(event.monitor_id))throw Error('Invalid or stale availability event');
}
// Reserve before touching an external provider. An ambiguous result is never retried automatically.
export async function deliverOnce(store,{streamId,event,subscription,channel,send,test=false}){
 const key=hash(`${streamId}:${event.monitor_id}:${event.id}:${subscription.subscription_id}:${channel}`);
 const reservation=await store.transact(db=>{
  db.deliveries ||= {};
  if(db.deliveries[key])return {duplicate:true,record:db.deliveries[key]};
  const record={channel,subscription_id:subscription.subscription_id,history_event_id:test?null:event.id,event_id:event.id,kind:test?'TEST':'HOUSING',status:'PENDING',attempted_at:new Date().toISOString(),provider_message_id:null,failure_reason:null};
  db.deliveries[key]=record;return {record};
 });
 if(reservation.duplicate)return {accepted:reservation.record.status==='SENT',id:reservation.record.provider_message_id,duplicate:true};
 let receipt;
 try{receipt=await send(event,subscription);if(receipt?.accepted!==true)throw Error('Not accepted');}
 catch(error){
  // Only our sanitized provider errors may enter the ledger. Never store arbitrary exception text.
  const reason=/^(WhatsApp provider HTTP \d{3}( \(code \d+\))?|Email provider HTTP \d{3})$/.test(error?.message||'')?error.message:'Delivery failed or outcome uncertain; inspect provider dashboard before retrying';
  await store.transact(db=>{Object.assign(db.deliveries[key],{status:'FAILED',failure_reason:reason});return null;});
  return {accepted:false};
 }
 await store.transact(db=>{Object.assign(db.deliveries[key],{status:'SENT',provider_message_id:receipt.id||null});return null;});
 return receipt;
}
export class SubscriptionDispatcher{
 constructor(store,{send,streamId,channel='email'}){if(!streamId||!['email','whatsapp'].includes(channel))throw Error('Missing stream ID or invalid channel');this.store=store;this.deliver=send;this.streamId=streamId;this.channel=channel;this.queues=new Map();}
 send(event){
  try{validateSubscriptionEvent(event);}catch(e){return Promise.reject(e);}
  const target=event.monitor_id;
  const task=(this.queues.get(target)||Promise.resolve()).then(async()=>{
   // Preserve the legacy Email batch keys so existing receipts survive this additive upgrade.
   const key=hash(`${this.streamId}:${target}:${event.id}${this.channel==='email'?'':':'+this.channel}`);
   const batch=await this.store.transact(db=>{
    if(db.batches[key])return {duplicate:true,accepted:db.batches[key].status==='finished'&&db.batches[key].receipts.every(r=>r.accepted===true)};
    const subscriptions=this.store.ordered(db,target,this.channel).filter(s=>Date.parse(s.subscribed_at)<=Date.parse(event.detectedAt));
    db.batches[key]={event_id:event.id,monitor_id:target,channel:this.channel,subscriptions:subscriptions.map(s=>s.subscription_id),status:'pending',receipts:[]};return subscriptions;
   });
   if(batch.duplicate)return {...batch,id:key};
   const receipts=[];
   for(const subscription of batch){
    // Recheck enabled/unsubscribed status immediately before each dispatch.
    const current=(await this.store.matching(target,this.channel)).find(s=>s.subscription_id===subscription.subscription_id);
    if(!current)continue;
    try{validateSubscriptionEvent(event);receipts.push({subscription_id:current.subscription_id,...await deliverOnce(this.store,{streamId:this.streamId,event,subscription:current,channel:this.channel,send:this.deliver})});}
    catch{receipts.push({subscription_id:current.subscription_id,accepted:false});}
   }
   await this.store.transact(db=>{db.batches[key].status='finished';db.batches[key].receipts=receipts;return null;});
   return {accepted:receipts.every(r=>r.accepted===true),id:key,count:receipts.length};
  });this.queues.set(target,task.catch(()=>{}));return task;
 }
}
