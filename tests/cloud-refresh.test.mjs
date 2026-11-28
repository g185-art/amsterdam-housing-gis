import test from 'node:test';
import assert from 'node:assert/strict';
import {transport} from '../cloud/transport.js';
import {refreshDelay,retryAfterDelay,readBoundedResponse} from '../cloud/refresh-policy.js';

test('failure backoff grows from persisted consecutive statuses and resets after success',()=>{
 assert.equal(refreshDelay({interval:60000,status:'network_error',previousStatuses:[]}),180000);
 assert.equal(refreshDelay({interval:60000,status:'network_error',previousStatuses:['parser_error','unverified']}),720000);
 assert.equal(refreshDelay({interval:60000,status:'network_error',previousStatuses:['healthy_available','network_error']}),180000);
 assert.equal(refreshDelay({interval:60000,status:'healthy_available',previousStatuses:['network_error'],retryAfterMs:999999}),60000);
 assert.equal(refreshDelay({interval:3600000,status:'unverified',previousStatuses:Array(8).fill('unverified')}),10800000);
 assert.equal(refreshDelay({interval:60000,status:'network_error',retryAfterMs:86400000}),86400000);
});
test('Retry-After supports seconds and HTTP date without shortening provider cooldown',()=>{
 const now=Date.parse('2026-11-28T00:00:00Z');
 assert.equal(retryAfterDelay('120',now),120000);
 assert.equal(retryAfterDelay('Sun, 29 Nov 2026 00:00:00 GMT',now),86400000);
 for(const value of [null,'bad','-1','1.5'])assert.equal(retryAfterDelay(value,now),null);
});
test('streamed and declared oversize bodies are cancelled before parsing',async()=>{
 let cancelled=0;
 const response=new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(20));},cancel(){cancelled++;}}));
 await assert.rejects(readBoundedResponse(response,10),/response byte limit/i);assert.equal(cancelled,1);
 await assert.rejects(readBoundedResponse(new Response('tiny',{headers:{'content-length':'99'}}),10),/response byte limit/i);
 const read=await readBoundedResponse(new Response('small'),10);assert.equal(await read.text(),'small');
});
test('HTTP collector carries rate-limit deadline and never follows redirect or parses304',async()=>{
 for(const status of [302,304,429,503]){
  let calls=0;const c=transport({fetcher:async(_url,options)=>{calls++;assert.equal(options.redirect,'manual');return new Response(null,{status,headers:{'retry-after':'120'}});}});
  const r=await c.check({id:'domain',mode:'http'},{maxRequests:1});
  assert.ok(r.error);assert.deepEqual(r.plans,[]);assert.equal(calls,1);
  if([429,503].includes(status))assert.equal(r.retry_after_ms,120000);
  await c.close();
 }
});
test('oversize body or exhausted shared request budget cannot reach parser/network',async()=>{
 const c=transport({fetcher:async()=>new Response('x'.repeat(100))});
 const r=await c.check({id:'domain',mode:'http'},{maxRequests:1,maxResponseBytes:10});assert.ok(r.error);assert.deepEqual(r.plans,[]);
 const blocked=transport({fetcher:()=>assert.fail('budget exceeded')});
 const denied=await blocked.check({id:'domain',mode:'http'},{maxRequests:1,requestBudget:{remaining:0}});assert.ok(denied.error);assert.deepEqual(denied.plans,[]);
 for(const maxRequests of [0,-1,1.5,NaN])await assert.rejects(blocked.check({id:'domain',mode:'http'},{maxRequests}),/request limit/i);
 await c.close();await blocked.close();
});
test('shared job budget spans checks and scheduled config rejects invalid ceilings before dependencies',async()=>{
 let calls=0;const c=transport({fetcher:async()=>{calls++;return new Response(null,{status:503});}}),requestBudget={remaining:1};
 await c.check({id:'domain',mode:'http'},{maxRequests:8,requestBudget});await c.check({id:'student-experience',mode:'http'},{maxRequests:8,requestBudget});
 assert.equal(calls,1);assert.equal(requestBudget.remaining,0);await c.close();
 const {runScheduledFromEnvironment}=await import('../cloud/scheduled.js');
 const forbidden=()=>assert.fail('invalid configuration constructed dependency');
 for(const config of [{MONITOR_JOB_REQUEST_LIMIT:'0'},{MONITOR_JOB_REQUEST_LIMIT:'1001'},{MONITOR_RESPONSE_BYTE_LIMIT:'-1'},{MONITOR_RESPONSE_BYTE_LIMIT:'16777217'}]){
  await assert.rejects(runScheduledFromEnvironment({DATABASE_URL:'postgres://fixture.invalid/zero',...config},{poolFactory:forbidden,collectorFactory:forbidden}),/limit/);
 }
});
