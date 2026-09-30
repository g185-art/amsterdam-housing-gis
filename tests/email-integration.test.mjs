import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {providers} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {HistoryRepository} from '../outputs/Amsterdam-Housing-Watch/history/repository.js';
import {notifyHistory} from '../outputs/Amsterdam-Housing-Watch/notifications/history.js';
import {EmailChannel,NotificationService} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';
import {SubscriptionStore,SubscriptionDispatcher} from '../scripts/email-subscriptions.mjs';
import {createEmailTransport} from '../scripts/email-relay.mjs';

test('Monitor → normalized Listing → committed History → Email; identical/error/unknown/stale observations never duplicate delivery',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'housing-email-'));
 try{
 const data={},area={get:async key=>structuredClone({[key]:data[key]}),set:async v=>Object.assign(data,structuredClone(v))};
 const repo=new HistoryRepository(area);let sends=0,clock=Date.now()-20000;
 const config={apiKey:'synthetic-test-key',from:'test@example.invalid',to:'recipient@example.invalid',streamId:'test-only',ledgerDir:dir,fetchImpl:async(url,options)=>{
  sends++;assert.equal(url,'https://api.resend.com/emails');assert.match(options.headers['Idempotency-Key'],/^[a-f0-9]{64}$/);assert.ok(Object.keys(data).length);return {ok:true,json:async()=>({id:'fixture-receipt'})};
 }};
 const store=new SubscriptionStore(join(dir,'subscriptions.json'),{now:()=>Date.now()-30000});
 const session=await store.verify((await store.challenge('recipient@example.invalid')).token);
 await store.subscribe(session,'domain');
 const other=await store.verify((await store.challenge('other@example.invalid')).token);
 await store.subscribe(other,'domain-diemen');
 const dispatcher=()=>new SubscriptionDispatcher(store,{streamId:'integration',send:(event,subscription)=>{
  assert.equal(event.monitor_id,'domain');assert.equal(subscription.email,'recipient@example.invalid');
  return createEmailTransport({...config,to:subscription.email,streamId:subscription.subscription_id}).send(event);
 }});
 const service=new NotificationService([new EmailChannel({enabled:true,transport:dispatcher()})]);
 const observe=async(status,error=null)=>{
  const at=new Date(clock+=1000).toISOString();
  const listings=error?[]:[providers.domain.normalize({sourceId:'1101569',name:'Standard Studio',status,evidence:status},at)];
  return repo.record({provider:'domain',observed_at:at,listings,error});
 };
 await observe('unavailable');const changed=await observe('available');
 assert.equal(changed.events.length,1);assert.equal(changed.events[0].type,'NEW_LISTING');
 assert.equal((await notifyHistory(changed,'domain',service))[0].status,'accepted');assert.equal(sends,1);
 const repeated=await observe('available');assert.equal(repeated.events.length,0);await notifyHistory(repeated,'domain',service);
 await notifyHistory(await observe('unknown'),'domain',service);
 await notifyHistory(await observe('available','parser failure'),'domain',service);
 await notifyHistory(await observe('available'),'domain',service);
 await notifyHistory(changed,'domain',service,{},Date.parse(changed.events[0].observed_at)+180001);
 // Replayed event after relay restart is acknowledged from durable receipt, never sent again.
 const restarted=new NotificationService([new EmailChannel({enabled:true,transport:dispatcher()})]);
 await notifyHistory(changed,'domain',restarted);
 assert.equal(sends,1);assert.equal((await repo.read('domain')).events.length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
