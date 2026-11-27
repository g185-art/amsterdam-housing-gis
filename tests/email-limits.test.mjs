import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SubscriptionStore,SubscriptionDispatcher} from '../scripts/email-subscriptions.mjs';
test('verification consumes a durable hourly limit and cooldown even after proof',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'email-limit-'));let now=Date.now();
 try{let store=new SubscriptionStore(join(dir,'s.json'),{now:()=>now});let c=await store.challenge('one@example.invalid');await store.verify(c.token);
 await assert.rejects(store.challenge('one@example.invalid'),/minute/);
 for(let i=1;i<100;i++){c=await store.challenge(`a${i}@example.invalid`);await store.verify(c.token);}
 store=new SubscriptionStore(join(dir,'s.json'),{now:()=>now});await assert.rejects(store.challenge('over@example.invalid'),/rate limit/);
 now+=3600001;await store.challenge('over@example.invalid');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('no recipients is skipped, never provider accepted',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'email-empty-'));
 try{const store=new SubscriptionStore(join(dir,'s.json'));const d=new SubscriptionDispatcher(store,{streamId:'fixture',send:()=>assert.fail('No transport')});
 const result=await d.send({id:'empty',monitor_id:'domain',type:'AVAILABILITY_DETECTED',availability:'available',detectedAt:new Date().toISOString()});
 assert.equal(result.accepted,false);assert.equal(result.status,'skipped');assert.equal(result.reason,'no_recipients');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('no-recipient replay and all-unsubscribed snapshot propagate skipped through EmailChannel',async()=>{
 const {EmailChannel}=await import('../outputs/Amsterdam-Housing-Watch/notifications/service.js');
 const dir=await mkdtemp(join(tmpdir(),'email-skips-'));
 try{let store=new SubscriptionStore(join(dir,'s.json'));let dispatcher=new SubscriptionDispatcher(store,{streamId:'fixture',send:()=>assert.fail('No transport')});
 const event={id:'empty-replay',monitor_id:'domain',type:'AVAILABILITY_DETECTED',availability:'available',detectedAt:new Date().toISOString()};
 let channel=new EmailChannel({enabled:true,transport:dispatcher});assert.equal((await channel.send(event)).status,'skipped');
 store=new SubscriptionStore(join(dir,'s.json'));dispatcher=new SubscriptionDispatcher(store,{streamId:'fixture',send:()=>assert.fail('No transport')});channel=new EmailChannel({enabled:true,transport:dispatcher});assert.equal((await channel.send(event)).status,'skipped');
 const session=await store.verify((await store.challenge('skip@example.invalid')).token);const sub=await store.subscribe(session,'domain');
 const original=store.matching.bind(store);store.matching=async target=>{await store.unsubscribe(session,sub.subscription_id);return original(target);};
 await new Promise(r=>setTimeout(r,5));assert.equal((await channel.send({...event,id:'all-skipped',detectedAt:new Date().toISOString()})).status,'skipped');
 }finally{await rm(dir,{recursive:true,force:true});}
});
