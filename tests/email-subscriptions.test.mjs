import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SubscriptionStore,SubscriptionDispatcher} from '../scripts/email-subscriptions.mjs';

test('verified subscriptions persist, deduplicate, preserve settings priority and rejoin at queue end',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'subscriptions-'));let now=Date.now();
 const store=new SubscriptionStore(join(dir,'subscriptions.json'),{now:()=>now});
 try{
  const challenge=await store.challenge('Alice@Example.com');
  assert.deepEqual(await store.matching('domain'),[]);
  const session=await store.verify(challenge.token);
  await assert.rejects(store.verify(challenge.token));
  const a=await store.subscribe(session,'domain');
  assert.equal(a.email,'alice@example.com');assert.equal(a.verified,true);
  assert.equal((await store.subscribe(session,'domain')).subscription_id,a.subscription_id);
  const bSession=await store.verify((await store.challenge('b@example.com')).token);
  now++;const b=await store.subscribe(bSession,'domain');
  await store.update(session,a.subscription_id,false);
  assert.deepEqual((await store.matching('domain')).map(s=>s.subscription_id),[b.subscription_id]);
  now++;await store.update(session,a.subscription_id,true);
  assert.equal((await store.matching('domain'))[0].subscribed_at,a.subscribed_at);
  await assert.rejects(store.update(bSession,a.subscription_id,false));
  await store.unsubscribe(session,a.subscription_id);
  const a2=await store.subscribe(session,'domain');assert.notEqual(a2.subscription_id,a.subscription_id);
  assert.deepEqual((await store.matching('domain')).map(s=>s.subscription_id),[b.subscription_id,a2.subscription_id]);
  await store.subscribe(session,'domain-diemen');
  assert.equal((await store.matching('domain-diemen')).length,1);
  assert.equal((await new SubscriptionStore(join(dir,'subscriptions.json')).matching('domain')).length,2);
  await assert.rejects(store.subscribe(session,'campus'));
  const expired=await store.challenge('expired@example.com');now+=16*60000;
  await assert.rejects(store.verify(expired.token));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('HistoryEvent subscriber routing is per-target FIFO with stable ties and durable duplicate/unsafe-event suppression',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'fifo-'));const now=Date.now();
 const store=new SubscriptionStore(join(dir,'s.json'),{now:()=>now});const sent=[];
 try{
  const sessions=[];
  for(const email of ['a@example.com','b@example.com','other@example.com']){
   const session=await store.verify((await store.challenge(email)).token);sessions.push(session);
   await store.subscribe(session,email.startsWith('other')?'domain-diemen':'domain');
  }
  // Imported equal timestamps must use the stable ID tie-break, regardless of insertion order.
  await store.transact(db=>{for(const s of db.subscriptions)s.subscribed_at=new Date(now).toISOString();return null;});
  const ordered=await store.matching('domain');
  assert.deepEqual(ordered.map(s=>s.subscription_id),ordered.map(s=>s.subscription_id).sort());
  const send=async(event,subscription)=>{sent.push(subscription.subscription_id);return {accepted:true,id:'fixture'};};
  const dispatcher=new SubscriptionDispatcher(store,{send,streamId:'test'});
  const event={id:'domain:1',monitor_id:'domain',type:'AVAILABILITY_DETECTED',availability:'available',detectedAt:new Date(now).toISOString()};
  await Promise.all([dispatcher.send(event),dispatcher.send(event)]);
  assert.deepEqual(sent,ordered.map(s=>s.subscription_id));
  await store.subscribe(sessions[2],'domain');
  await new SubscriptionDispatcher(store,{send,streamId:'test'}).send(event);
  assert.equal(sent.length,2);
  for(const invalid of [{availability:'unknown'},{availability:'error'},{error:'parser'},{detectedAt:new Date(now-180001).toISOString()},{monitor_id:'campus'}])await assert.rejects(dispatcher.send({...event,...invalid,id:'domain:2'}));
  assert.equal(sent.length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('subscription UI and relay verification endpoints require proof and route only to verified target recipients',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');
 const {EventEmitter}=await import('node:events');
 const dir=await mkdtemp(join(tmpdir(),'relay-subscriptions-'));const deliveries=[];
 const server=createRelay({apiKey:'fixture',from:'verified@example.invalid',streamId:'http-test',extensionId:'a'.repeat(32),ledgerDir:dir,fetchImpl:async(url,options)=>{deliveries.push(JSON.parse(options.body));return {ok:true,json:async()=>({id:'fixture'})};}});
 // Exercise the actual HTTP request handler without binding a port or sending external email.
 const request=(path,body={},session='',origin='http://127.0.0.1:8765',method='POST')=>new Promise((resolve,reject)=>{
  const req=new EventEmitter();Object.assign(req,{url:path,method,headers:{host:'127.0.0.1:8767',origin,authorization:session?`Bearer ${session}`:undefined},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}});
  let status=200;const res={setHeader(){},writeHead(code){status=code;},end(text){resolve({status,text:String(text)});}};
  try{server.emit('request',req,res);}catch(e){reject(e);}
 });
 try{
  const page=await request('/subscriptions',{},'','', 'GET');assert.equal(page.status,200);assert.match(page.text,/email/);assert.match(page.text,/subscribe/);
  assert.equal((await request('/subscriptions/create',{monitor_id:'domain'})).status,400);
  assert.equal((await request('/request-verification',{email:'test@example.invalid'},'','https://untrusted.invalid')).status,403);
  assert.equal((await request('/request-verification',{email:'test@example.invalid',monitor_ids:['domain']})).status,200);
  assert.match(deliveries[0].text,/http:\/\/127\.0\.0\.1:8765\/dashboard\.html#verify=/);
  const secret=deliveries[0].text.match(/#verify=([a-f0-9]+)/)[1];
  const verified=await request('/verify',{token:secret});assert.equal(verified.status,200);const session=JSON.parse(verified.text).session;
  assert.equal((await request('/verify',{token:secret})).status,400);
  assert.equal(JSON.parse((await request('/subscriptions/list',{},session)).text).subscriptions.length,1);
  assert.equal((await request('/subscriptions/create',{monitor_id:'domain'},session)).status,200);
  const rows=JSON.parse((await request('/subscriptions/list',{},session)).text);assert.equal(rows.targets.length,5);assert.equal(rows.subscriptions.length,1);
  const event={id:'domain:99',monitor_id:'domain',type:'AVAILABILITY_DETECTED',availability:'available',provider:'domain',property:'Fixture',detectedAt:new Date().toISOString()};
  assert.equal((await request('/email',event,session)).status,403);
  const result=await request('/email',event,'',`chrome-extension://${'a'.repeat(32)}`);assert.equal(JSON.parse(result.text).accepted,true);
  assert.equal(deliveries.length,2);assert.deepEqual(deliveries[1].to,['test@example.invalid']);
  await request('/email',event,'',`chrome-extension://${'a'.repeat(32)}`);assert.equal(deliveries.length,2);
 }finally{server.close();await rm(dir,{recursive:true,force:true});}
});

test('unconfigured relay exposes targets but refuses email without credentials or network calls',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');
 const dir=await mkdtemp(join(tmpdir(),'unconfigured-relay-'));
 const server=createRelay({ledgerDir:dir,fetchImpl:()=>{throw Error('Must not send');}});
 const request=url=>new Promise(resolve=>{
  const req={url,method:'POST',headers:{host:'127.0.0.1:8767',origin:'http://127.0.0.1:8765'},async *[Symbol.asyncIterator](){yield '{}';}};
  let status;server.emit('request',req,{setHeader(){},writeHead(s){status=s;},end(body){resolve({status,body:JSON.parse(body)});}});
 });
 try{const result=await request('/subscriptions/targets');assert.equal(result.status,200);assert.equal(result.body.emailConfigured,false);assert.equal(result.body.verificationEnabled,false);assert.equal(result.body.targets.length,5);assert.equal((await request('/request-verification')).status,503);}
 finally{server.close();await rm(dir,{recursive:true,force:true});}
});

test('local relay reports verification availability separately from general email credentials',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');const dir=await mkdtemp(join(tmpdir(),'relay-verification-status-'));
 const server=createRelay({apiKey:'fixture',from:'verified@example.invalid',streamId:'fixture-stream',extensionId:'a'.repeat(32),ledgerDir:dir,fetchImpl:async()=>({ok:true,json:async()=>({id:'fixture'})})});
 const request=()=>new Promise(resolve=>{const req={url:'/subscriptions/targets',method:'POST',headers:{host:'127.0.0.1:8767',origin:'http://127.0.0.1:8765','content-type':'application/json'},async *[Symbol.asyncIterator](){yield '{}';}};server.emit('request',req,{setHeader(){},writeHead(status){this.status=status;},end(body){resolve({status:this.status,body:JSON.parse(body)});}});});
 try{const result=await request();assert.equal(result.status,200);assert.equal(result.body.emailConfigured,true);assert.equal(result.body.verificationEnabled,true);}
 finally{server.close();await rm(dir,{recursive:true,force:true});}
});

test('configured local relay keeps real verification disabled without explicit approval',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');const dir=await mkdtemp(join(tmpdir(),'relay-verification-default-off-'));
 const server=createRelay({apiKey:'fixture',from:'verified@example.invalid',streamId:'fixture-stream',extensionId:'a'.repeat(32),ledgerDir:dir});
 const request=url=>new Promise(resolve=>{const req={url,method:'POST',headers:{host:'127.0.0.1:8767',origin:'http://127.0.0.1:8765','content-type':'application/json'},async *[Symbol.asyncIterator](){yield '{}';}};server.emit('request',req,{setHeader(){},writeHead(status){this.status=status;},end(body){resolve({status:this.status,body:JSON.parse(body)});}});});
 try{const state=await request('/subscriptions/targets');assert.equal(state.status,200);assert.equal(state.body.emailConfigured,true);assert.equal(state.body.verificationEnabled,false);assert.equal((await request('/request-verification')).status,503);}
 finally{server.close();await rm(dir,{recursive:true,force:true});}
});
