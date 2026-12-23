import test from 'node:test';
import assert from 'node:assert/strict';
import edge from '../edge/worker.mjs';
import {runScheduledFromEnvironment} from '../cloud/scheduled.js';

import {snapshotPublisher} from '../cloud/snapshot-publisher.js';
import {transport} from '../cloud/transport.js';
import {websiteFixture} from './helpers/website-fixture.mjs';

test('legacy multi-source snapshots cannot cross the public single-source boundary', async () => {
 const snapshot=websiteFixture(Date.now());
 let stored;
 const publish=snapshotPublisher({CF_ACCOUNT_ID:'a'.repeat(32),CF_KV_NAMESPACE_ID:'b'.repeat(32),CF_KV_WRITE_TOKEN:'test'},
  async (url,options)=>{
   assert.equal(options.method,'PUT');
   assert.equal(options.redirect,'error');
   assert.match(url,/\/values\/v0\?expiration_ttl=86400$/);
   stored=options.body;
   return Response.json({success:true});
  },{mode:'production',approvedTargets:snapshot.monitorStatus.map(m=>m.monitor_id),
   approvedBuildings:snapshot.buildings.map(b=>b.building_id),publicationExpires:Date.now()+60000});
 const env={PUBLIC_SNAPSHOT:{get:async()=>stored}};
 const request=(path,method)=>edge.fetch(new Request('https://example.test'+path,{method}),env);
 assert.equal((await request('/api/v0')).status,503);
 await assert.rejects(publish({contractVersion:'wrong'},AbortSignal.timeout(1000)));
 await publish(snapshot,AbortSignal.timeout(1000));
 assert.deepEqual(JSON.parse(stored),snapshot);
 assert.equal((await request('/api/v0')).status,503);
 assert.equal((await request('/api/v0','POST')).status,405);
 for (const path of ['/api/v0?debug=1','/validation.html','/dashboard.html','/local-bridge.js']) {
  assert.equal((await request(path)).status,404);
 }
});

test('scheduled HTTP acquisition stops on access denial without retry or redirect', async () => {
 let requests=0;
 const collector=transport({fetcher:async (_url,options)=>{
  requests++;
  assert.equal(options.redirect,'manual');
  return new Response('',{status:403});
 }});
 const result=await collector.check({id:'domain',mode:'http'},{maxRequests:1,signal:AbortSignal.timeout(1000)});
 assert.equal(result.error,'verification');
 assert.equal(result.requests[0].http_status,403);
 assert.equal(requests,1);
});

test('E1 requires no snapshot binding and keeps unavailable data distinct from empty inventory', async () => {
 const response = await edge.fetch(new Request('https://example.test/api/v0'), {});
 assert.equal(response.status,503);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await response.json(),{error:'Snapshot unavailable'});
});

test('scheduled transport refuses an unapproved endpoint before contacting it', async () => {
 const collector = transport({fetcher: () => assert.fail('Unexpected source request')});
 const result = await collector.check({id:'student-experience', mode:'http'}, {
  maxRequests:1,
  allowedUrls:new Set(['https://studentexperience.com/studios?locationId=99&los=shortstay'])
 });
 assert.equal(result.error, 'network');
 assert.equal(result.plans.length, 0);
});

test('scoped Minervahaven collection rejects partial HTML before it can update history', async () => {
 const url='https://studentexperience.com/studios?locationId=2&los=shortstay';
 const collector=transport({fetcher:async ()=>new Response(`
  <form id="filterForm"><select id="shortstay-location"><option selected value="2"></option></select></form>
  <a class="studio" href="/studio-types/11?academicTermId=1646">
   <span class="studio-title-location">Amsterdam Minervahaven</span>
   <span class="studio-title-type">Studio</span><span class="button">More info</span>
  </a>`)});
 const sample=await collector.check({id:'student-experience',mode:'http'}, {maxRequests:1,allowedUrls:new Set([url])});
 assert.equal(sample.error,'structure');
 assert.equal(sample.requests[0].http_status,200);
 assert.deepEqual(sample.plans,[]);
});

const target = 'student-experience';
const kv = {CF_ACCOUNT_ID:'a'.repeat(32), CF_KV_NAMESPACE_ID:'b'.repeat(32), CF_KV_WRITE_TOKEN:'fixture'};
const pilot = {
 MONITOR_RUN_MODE:'private-pilot', MONITOR_TARGETS:target, LIVE_MONITORING_APPROVED:'true',
 MONITOR_APPROVED_URLS:'https://studentexperience.com/studios?locationId=2&los=shortstay',
 PILOT_DATABASE_URL:'postgres://fixture.invalid/pilot',
 PILOT_APPROVAL_STARTS_AT:new Date(Date.now()-60000).toISOString(),
 STUDENT_EXPERIENCE_INTERVAL_SECONDS:'1800'
};
const future = () => new Date(Date.now()+600000).toISOString();
const forbidden = () => assert.fail('Invalid configuration reached an external dependency');
const blocked = {poolFactory:forbidden, collectorFactory:forbidden, fetcher:forbidden, runJob:forbidden};

test('private pilot rejects every public write setting before constructing dependencies', async () => {
 for(const config of [kv, ...Object.entries(kv).map(([key,value])=>({[key]:value})),
  {CF_KV_WRITE_TOKEN:''}, {PUBLICATION_APPROVED_UNTIL:future()}]){
  await assert.rejects(runScheduledFromEnvironment({...pilot, MONITOR_APPROVAL_EXPIRES_AT:future(), ...config},blocked),
   /Private pilot cannot use public publication configuration/);
 }
});

test('real collection requires explicit mode and independent, current publication approval and source qualification', async () => {
 const {MONITOR_RUN_MODE:_,PILOT_DATABASE_URL:__,...implicit}=pilot;
 const collection={...implicit, MONITOR_APPROVAL_EXPIRES_AT:future()};
 await assert.rejects(runScheduledFromEnvironment(collection,blocked),/Explicit run mode/);
 const production={...collection, ...kv, MONITOR_RUN_MODE:'production',DATABASE_URL:'postgres://fixture.invalid/production'};
 for(const expiry of [undefined,'invalid','2099','2000-01-01T00:00:00.000Z']){
  await assert.rejects(runScheduledFromEnvironment({...production,PUBLICATION_APPROVED_UNTIL:expiry},blocked),/Publication approval/);
 }
 await assert.rejects(runScheduledFromEnvironment({...production,PUBLICATION_APPROVED_UNTIL:future()},blocked),/not qualified for public publication/);
});

test('approved private pilot passes the existing persistence runner only the pilot database and no publisher', async () => {
 const pool={end:async()=>{}}, collector={close:async()=>{}};
 const approved={...pilot,MONITOR_APPROVAL_EXPIRES_AT:future()};
 await assert.rejects(runScheduledFromEnvironment({...approved,DATABASE_URL:'postgres://fixture.invalid/production'},blocked),/isolated PILOT_DATABASE_URL/);
 await assert.rejects(runScheduledFromEnvironment({...approved,PILOT_DATABASE_URL:''},blocked),/isolated PILOT_DATABASE_URL/);
 let persisted=0;
 const result=await runScheduledFromEnvironment(approved,{
  poolFactory:url=>{assert.equal(url,pilot.PILOT_DATABASE_URL);return pool;}, collectorFactory:()=>collector, fetcher:forbidden,
  async runJob({pool:actualPool,collector:actualCollector,publish,targets,allowedUrls,maxRequests,maxTotalRequests,pilotWindow}){
   assert.equal(actualPool,pool);
   assert.equal(actualCollector,collector);
   assert.equal(publish,null);
   assert.deepEqual(targets.filter(t=>t.enabled).map(t=>t.id),[target]);
   assert.deepEqual([...allowedUrls],[pilot.MONITOR_APPROVED_URLS]);
   assert.equal(pilotWindow.url,pilot.MONITOR_APPROVED_URLS);
   assert.equal(maxRequests,1);
   assert.equal(maxTotalRequests,1);
   persisted++;
   return {published:false};
  }
 });
 assert.equal(persisted,1);
 assert.deepEqual(result,{published:false});
});

test('pilot preflight blocks unsafe windows, cadence, extra URLs and request settings', async () => {
 const approved={...pilot,MONITOR_APPROVAL_EXPIRES_AT:future()};
 for (const invalid of [
  {PILOT_APPROVAL_STARTS_AT:undefined},
  {PILOT_APPROVAL_STARTS_AT:future()},
  {MONITOR_APPROVAL_EXPIRES_AT:new Date(Date.now()+7200000).toISOString()},
  {STUDENT_EXPERIENCE_INTERVAL_SECONDS:'1799'},
  {MONITOR_JOB_REQUEST_LIMIT:'2'},
  {MONITOR_REQUEST_LIMIT:'2'},
  {MONITOR_JOB_TIMEOUT_SECONDS:'121'},
  {MONITOR_APPROVED_URLS:pilot.MONITOR_APPROVED_URLS+',https://example.test/'},
 ]) await assert.rejects(runScheduledFromEnvironment({...approved,...invalid},blocked),/Private pilot requires/);
});

test('zero-target test publishes only a pristine offline snapshot; no mode defaults to idle without KV', async () => {
 const fresh=websiteFixture();
 const clean={...fresh,roomTypes:[],listings:[],history:[],monitorStatus:fresh.monitorStatus.map(m=>({
  ...m,status:'OFFLINE',last_checked:null,last_success:null
 }))};
 let writes=0;
 const deps={
  poolFactory:()=>({end:async()=>{}}), collectorFactory:()=>({close:async()=>{}}),
  fetcher:async (_url,options)=>{writes++;assert.deepEqual(JSON.parse(options.body),clean);return Response.json({success:true});},
  async runJob({targets,publish,signal}){
   assert.ok(targets.every(t=>!t.enabled));
   if(publish){
    await assert.rejects(publish({...fresh,monitorStatus:clean.monitorStatus,listings:[]},signal),/pristine offline snapshot/);
    await assert.rejects(publish({...clean,monitorStatus:fresh.monitorStatus},signal),/pristine offline snapshot/);
    await publish(clean,signal);
   }
   return {published:Boolean(publish)};
  }
 };
 const idle={MONITOR_TARGETS:'',LIVE_MONITORING_APPROVED:'false',DATABASE_URL:'postgres://fixture.invalid/zero'};
 assert.deepEqual(await runScheduledFromEnvironment(idle,deps),{published:false});
 await assert.rejects(runScheduledFromEnvironment({...idle,MONITOR_RUN_MODE:'zero-target-test',CF_KV_WRITE_TOKEN:''},blocked),/Incomplete snapshot publisher configuration/);
 await assert.rejects(runScheduledFromEnvironment({...idle,MONITOR_RUN_MODE:'zero-target-test',MONITOR_TARGETS:target},blocked),/cannot enable collection/);
 await assert.rejects(runScheduledFromEnvironment({...idle,...kv},blocked),/Explicit run mode/);
 assert.deepEqual(await runScheduledFromEnvironment({...idle,...kv,MONITOR_RUN_MODE:'zero-target-test'},deps),{published:true});
 assert.equal(writes,1);
});

test('production snapshot policy rejects expired approval and data from out-of-scope targets', async () => {
 const snapshot=websiteFixture();
 const scope={mode:'production',approvedTargets:['domain'],approvedBuildings:['domain-south-east']};
 const signal=AbortSignal.timeout(1000);
 assert.throws(()=>snapshotPublisher(kv,forbidden),/publication policy is required/);
 const expired=snapshotPublisher(kv,forbidden,{...scope,publicationExpires:Date.now()-1000});
 await assert.rejects(expired(snapshot,signal),/approval expired/);
 let writes=0;
 const publish=snapshotPublisher(kv,async ()=>{
  writes++;
  return Response.json({success:true});
 },{...scope,publicationExpires:Date.parse(future())});
 await assert.rejects(publish(snapshot,signal),/outside the approved publication scope/);
 const scoped={...snapshot,roomTypes:snapshot.roomTypes.filter(r=>r.building_id==='domain-south-east'),
  listings:snapshot.listings.filter(r=>r.monitor_id==='domain'),history:snapshot.history.filter(r=>r.monitor_id==='domain'),
  monitorStatus:snapshot.monitorStatus.map(m=>m.monitor_id==='domain'?m:{...m,status:'OFFLINE',last_checked:null,last_success:null})};
 await publish(scoped,signal);
 assert.equal(writes,1);
});
