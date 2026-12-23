import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {SubscriptionStore} from '../scripts/email-subscriptions.mjs';
import {ingest,dispatchAlert} from '../cloud/extension-alerts.js';
import {matchesFocus,validateFocus} from '../outputs/Amsterdam-Housing-Watch/notifications/focus.js';
import {createSnapshotServer} from '../scripts/snapshot-service.mjs';

async function setup(t){
 const dir=await mkdtemp(join(tmpdir(),'ahi-alerts-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let now=Date.now();
 const reopen=()=>new SubscriptionStore(join(dir,'db'),{now:()=>now});
 const store=reopen(),data=websiteFixture(now),room=data.listings[0].room_type_id;
 const session=await store.verify((await store.challenge('test@example.invalid')).token);
 const calls=[];
 const send=async e=>{calls.push(e);return {status:'simulated'};};
 return {dir,store,session,data,room,send,calls,reopen,advance:n=>now+=n};
}

test('room IDs are scoped to their building, empty means all and paused means none',async t=>{
 const {room}=await setup(t);
 const rule=validateFocus({domain:{rooms:[room],enabled:true}}).domain;
 assert.ok(matchesFocus(rule,room));
 assert.ok(!matchesFocus(rule,null));
 assert.ok(matchesFocus({enabled:true,rooms:[]},room));
 assert.ok(!matchesFocus({...rule,enabled:false},room));
 assert.throws(()=>validateFocus({'domain-diemen':rule}));
});

test('loopback ingest stores private opening evidence, V0 stays history free, first summary survives restart exactly once',async t=>{
 const {dir,store,session,data,room,send,calls,reopen,advance}=await setup(t);
 const file=join(dir,'v0'),extensionId='b'.repeat(32);
 const server=createSnapshotServer({file,extensionId,alerts:s=>ingest(store,s)});
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const post=()=>fetch('http://127.0.0.1:'+server.address().port+'/ingest',{method:'POST',headers:{Origin:'chrome-extension://'+extensionId,'Content-Type':'application/json'},body:JSON.stringify(data)});
 assert.equal((await post()).status,200);
 assert.deepEqual(JSON.parse(await readFile(file)).snapshot.history,[]);
 advance(100);
 await store.subscribe(session,'domain',[room]);
 assert.equal(await dispatchAlert(reopen(),send),'simulated');
 assert.equal(calls[0].type,'CURRENT_AVAILABILITY');
 assert.equal((await post()).status,200);
 assert.equal(await dispatchAlert(store,send),'idle');
 assert.equal(calls.length,1);
});

for(const scenario of ['closed','expired','unknown','paused','unsubscribed','wrong room','wrong source']){
 test('before delivery: '+scenario,async t=>{
  const {store,session,data,room,send,calls,advance}=await setup(t);
  const sub=await store.subscribe(session,'domain',scenario==='wrong room'?[room+'1']:[room]);
  if(scenario==='wrong source')data.monitorStatus[0].source_url='https://example.invalid/';
  await ingest(store,data);
  if(scenario==='paused')await store.update(session,sub.subscription_id,false);
  if(scenario==='unsubscribed')await store.unsubscribe(session,sub.subscription_id);
  if(scenario==='expired')advance(180001);
  if(['unknown','closed'].includes(scenario)){
   const next=structuredClone(data);
   next.listings[0].current_available=false;
   if(scenario==='closed')next.listings[0].availability_status='unavailable';
   else next.monitorStatus[0].status='ERROR';
   await ingest(store,next);
  }
  const result=await dispatchAlert(store,send);
  assert.equal(calls.length,0);
  if(scenario==='unknown'){
   assert.equal(result,'waiting');advance(6000);
   await ingest(store,data);
   assert.equal(await dispatchAlert(store,send),'simulated');
  }
 });
}

test('retry rechecks the latest observation and preserves idempotency across restart',async t=>{
 const {store,session,data,reopen,advance}=await setup(t);
 await store.subscribe(session,'domain');
 await ingest(store,data);
 const keys=[];
 const send=async(e,s,k)=>{keys.push(k);return {status:keys.length===1?'retry':'simulated'};};
 assert.equal(await dispatchAlert(store,send),'retry');
 const older=structuredClone(data);
 older.monitorStatus[0].evaluated_at=new Date(Date.parse(data.monitorStatus[0].evaluated_at)-1).toISOString();
 await assert.rejects(async()=>ingest(store,older));
 advance(3000);
 assert.equal(await dispatchAlert(reopen(),send),'simulated');
 assert.equal(keys[0],keys[1]);
 assert.equal(await dispatchAlert(store,send),'idle');
});

test('new opening, repeated samples and return have distinct delivery semantics',async t=>{
 const {store,session,data,send,calls,advance}=await setup(t);
 await store.subscribe(session,'domain');
 const later=advance(3000);
 const next=websiteFixture(later);
 await ingest(store,next);
 assert.equal(await dispatchAlert(store,send),'simulated');
 assert.equal(calls[0].type,'AVAILABILITY_DETECTED');
 const repeat=websiteFixture(advance(10000));
 repeat.history=next.history;
 await ingest(store,repeat);
 assert.equal(await dispatchAlert(store,send),'idle');
 const closed=structuredClone(repeat);
 closed.listings[0].availability_status='unavailable';
 closed.listings[0].current_available=false;
 await ingest(store,closed);
 const back=websiteFixture(advance(10000));
 const event=back.history.find(e=>e.monitor_id==='domain'&&e.type==='NEW_LISTING');
 event.source_values.before='unavailable';
 Object.assign(event,{before:'unavailable',type:'LISTING_RETURNED',event_id:'domain:4',sequence:4});
 await ingest(store,back);
 assert.equal(await dispatchAlert(store,send),'simulated');
 assert.equal(calls.length,2);
});

test('lost transport acknowledgement cannot replay an uncertain delivery',async t=>{
 const {store,session,data,reopen,send}=await setup(t);
 await store.subscribe(session,'domain');
 await ingest(store,data);
 assert.equal(await dispatchAlert(store,async()=>{throw Error('lost receipt');}),'uncertain');
 await ingest(reopen(),data);
 assert.equal(await dispatchAlert(reopen(),send),'idle');
});
