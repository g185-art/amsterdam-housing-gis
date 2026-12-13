import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {projectPublic,shouldWrite} from '../scripts/public-snapshot.mjs';
import edge from '../edge/worker.mjs';
const now=Date.now(),iso=new Date(now).toISOString();
function example(){
 const s=JSON.parse(JSON.stringify(websiteFixture(now)).replaceAll('room-type:id:100"','room-type:id:1101569"').replaceAll('floorplan:id:100"','floorplan:id:1101569"').replaceAll('"source_id":"100"','"source_id":"1101569"'));
 s.history=s.history.filter(e=>e.monitor_id==='domain');
 s.monitorStatus=s.monitorStatus.filter(x=>x.monitor_id==='domain');
 s.monitorStatus[0].freshness_threshold_ms=300000;
 s.listings=s.listings.filter(x=>x.monitor_id==='domain');
 s.roomTypes=s.roomTypes.filter(x=>x.building_id==='domain-south-east');
 s.roomTypes[0].name='Standard Studio';
 Object.assign(s.listings[0],{availability_status:'unavailable',current_available:false});
 return s;
}
const project=(s,t=now,live=s)=>projectPublic({exportedAt:iso,snapshot:s},live,t);
test('publish only matched room observations, with original dates and no private fields',()=>{
 const s=example();Object.assign(s.listings[0],{source_values:{cookie:'private'},booking_url:'https://example.org/?private',rent_raw:'private'});
 s.monitorStatus[0].reason='private';
 const p=project(s);assert.equal(p.listings.length,1);assert.equal(p.listings[0].observed_at,iso);
 assert.equal(p.history.length,0);assert.ok(!JSON.stringify(p).includes('private'));
 assert.throws(()=>project(s,now+120001));assert.throws(()=>project(s,now,example()));
 for(const change of [s=>s.monitorStatus[0].status='ERROR',s=>s.roomTypes[0].name='SYNTHETIC FIXTURE',s=>s.listings[0].observation_fresh=false,
  s=>Object.assign(s.listings[0],{availability_status:'available',current_available:true})]){
  const v=example();change(v);assert.throws(()=>project(v));
 }
});
test('throttle KV writes and reject repeated and older observations',()=>{
 const last={attempt:now,observed:now};
 assert.equal(shouldWrite(last,now+119999,now+1000),false);
 for(const t of [now-1,now])assert.equal(shouldWrite(last,now+200000,t),false);
 assert.equal(shouldWrite(last,now+120000,now+120000),true);
});
test('expired KV never reports current availability or refreshes observation times',async()=>{
 const s=project(example());
 for(const key of ['last_checked','last_success','evaluated_at'])s.monitorStatus[0][key]=new Date(now-600000).toISOString();
 Object.assign(s.listings[0],{observed_at:s.monitorStatus[0].last_success,current_available:true,availability_status:'available'});
 const get=async()=>JSON.stringify(s);
 const response=await edge.fetch(new Request('https://example.org/api/v0'),{PUBLIC_SNAPSHOT:{get}});
 const data=await response.json();
 assert.equal(response.status,200);
 assert.ok(data.listings.every(x=>!x.current_available&&!x.observation_fresh));
 assert.equal(data.listings[0].observed_at,s.listings[0].observed_at);
});

test('edge rejects injected fields, private history, other providers and unreviewed URLs',async()=>{
 const request=body=>edge.fetch(new Request('https://example.org/api/v0'),{PUBLIC_SNAPSHOT:{get:async()=>JSON.stringify(body)}});
 const original=project(example());
 assert.equal((await request(original)).status,200);
 for(const inject of [s=>s.cookie='private',s=>s.listings[0].source_values={private:true},s=>s.listings[0].credential='private',
  s=>s.roomTypes[0].name='private',s=>s.listings[0].booking_url='https://example.org/private',
  s=>s.history.push({private:true}),s=>s.monitorStatus[0].reason='private']){
  const data=structuredClone(original);inject(data);const response=await request(data);
  assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/private/);
 }
 assert.equal((await request(websiteFixture(now))).status,503);
});
test('withdrawal disables open listings without changing original evidence',async()=>{
 const {withdraw}=await import('../scripts/public-snapshot.mjs');
 const s=project(example());
 Object.assign(s.listings[0],{availability_status:'available',current_available:true});
 const result=withdraw(s);
 assert.equal(result.monitorStatus[0].status,'ERROR');
 assert.equal(result.listings[0].current_available,false);
 assert.equal(result.listings[0].observation_fresh,false);
 assert.equal(result.listings[0].observed_at,s.listings[0].observed_at);
 assert.equal(s.listings[0].current_available,true);
});
test('public profile only includes South East and the local bridge',async()=>{
 const {build}=await import('../deploy/cloud-computer/ourdomain-build.mjs');
 const fs=await import('node:fs/promises'),{tmpdir}=await import('node:os');
 const dir=await fs.mkdtemp(tmpdir()+'/ahi-single-');
 try{
  await build(dir+'/ext',false,true);
  await build(dir+'/ext',true,true);
  const m=JSON.parse(await fs.readFile(dir+'/ext/manifest.json'));
  assert.deepEqual(m.host_permissions,['http://127.0.0.1/*','https://southeast-thisisourdomain.securerc.co.uk/*']);
  assert.deepEqual(Object.keys((await import(dir+'/ext/config.js')).OPTIONS),['domain']);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
