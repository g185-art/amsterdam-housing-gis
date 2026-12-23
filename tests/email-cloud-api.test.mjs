import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {SubscriptionStore} from '../scripts/email-subscriptions.mjs';
const origin='https://alerts.example.invalid';
function request(api,path,body={},options={}){return new Promise(resolve=>{const req={url:path,method:options.method||'POST',socket:{encrypted:options.encrypted??true,remoteAddress:'127.0.0.1'},headers:{host:options.host||'alerts.example.invalid',origin:options.origin??origin,'content-type':'application/json',...(options.session?{authorization:`Bearer ${options.session}`}:{})},async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(body));}};let status;const headers={};api.emit('request',req,{setHeader(k,v){headers[k]=v;},writeHead(s){status=s;},end(text=''){resolve({status,headers,body:text?(text.startsWith('{')?JSON.parse(text):text):null});}});});}

test('cloud API validates HTTPS origin/host/transport and never trusts forwarded headers',async()=>{
 const {createSubscriptionAPI}=await import('../cloud/email-api.js');
 assert.throws(()=>createSubscriptionAPI({publicOrigin:'http://alerts.example.invalid'}),/HTTPS/);
 const dir=await mkdtemp(join(tmpdir(),'email-api-'));const store=new SubscriptionStore(join(dir,'s.json'));
 const api=createSubscriptionAPI({publicOrigin:origin,allowedOrigins:[origin],rateLimit:async()=>true,store});
 try{for(const options of [{encrypted:false},{origin:'https://evil.invalid'},{origin:'null'},{host:'evil.invalid'}])assert.equal((await request(api,'/subscriptions/targets',{},options)).status,403);
 assert.equal((await request(api,'/email',{verified:true,synthetic:false})).status,404);
 const status=await request(api,'/subscriptions/targets');assert.equal(status.status,200);assert.equal(status.body.verificationEnabled,false);
 const portal=await request(api,'/subscriptions',{}, {method:'GET'});assert.equal(portal.status,200);assert.match(portal.body,/Housing email subscriptions/);assert.equal(portal.body.includes('relay and monitoring extension'),false);
 assert.equal((await request(api,'/subscriptions.js',{}, {method:'GET'})).status,200);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
test('cloud API retains proof/ownership, no unauthenticated PII and immutable configured verification links',async()=>{
 const {createSubscriptionAPI}=await import('../cloud/email-api.js');const dir=await mkdtemp(join(tmpdir(),'email-api-proof-'));const store=new SubscriptionStore(join(dir,'s.json'));let sent=[],reserved=0;
 const api=createSubscriptionAPI({publicOrigin:origin,allowedOrigins:[origin],rateLimit:async()=>true,store,verificationEnabled:true,reserveVerification:async()=>{reserved++;return true;},sendVerification:async message=>{sent.push(message);return {accepted:true};}});
 try{assert.equal((await request(api,'/subscriptions/targets')).body.verificationEnabled,true);assert.equal((await request(api,'/subscriptions/list')).status,401);
 assert.equal((await request(api,'/request-verification',{email:'owner@example.invalid',monitor_ids:['domain'],returnUrl:'https://evil.invalid'})).status,200);
 assert.equal(reserved,1);assert.equal(sent.length,1);assert.ok(sent[0].url.startsWith(origin+'/subscriptions#verify='));
 const token=new URL(sent[0].url).hash.slice('#verify='.length);const proof=await request(api,'/verify',{token});assert.equal(proof.status,200);
 assert.equal((await request(api,'/verify',{token})).status,401);
 const own=await request(api,'/subscriptions/list',{}, {session:proof.body.session});assert.equal(own.status,200);assert.equal(own.body.subscriptions.length,1);assert.equal(JSON.stringify(own.body).includes('owner@example.invalid'),false);
 const other=await store.verify((await store.challenge('other@example.invalid')).token);
 assert.equal((await request(api,'/subscriptions/unsubscribe',{subscription_id:own.body.subscriptions[0].subscription_id},{session:other})).status,401);
 assert.equal((await request(api,'/subscriptions/unsubscribe',{subscription_id:own.body.subscriptions[0].subscription_id},{session:proof.body.session})).status,200);
 assert.equal((await request(api,'/subscriptions/targets',{email:'owner@example.invalid'})).body.email,undefined);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
test('cloud API default-off verification and bounded request policy prevent sending',async()=>{
 const {createSubscriptionAPI}=await import('../cloud/email-api.js');const dir=await mkdtemp(join(tmpdir(),'email-api-off-'));const store=new SubscriptionStore(join(dir,'s.json'));let sends=0;
 const api=createSubscriptionAPI({publicOrigin:origin,allowedOrigins:[origin],rateLimit:async()=>true,store,sendVerification:async()=>{sends++;}});
 try{assert.equal((await request(api,'/subscriptions/targets')).body.verificationEnabled,false);assert.equal((await request(api,'/request-verification',{email:'off@example.invalid'})).status,503);assert.equal(sends,0);
 assert.equal((await request(api,'/verify',{token:'x'.repeat(20000)})).status,413);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
