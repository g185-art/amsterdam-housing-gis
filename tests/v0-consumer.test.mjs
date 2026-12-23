import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {projectV0} from '../outputs/Amsterdam-Housing-Watch/model/v0-projection.js';
import {readV0Service} from '../outputs/Amsterdam-Housing-Watch/model/v0-service.js';
import {readV0} from '../outputs/Amsterdam-Housing-Watch/model/v0-client.js';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {providers} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
const properties=JSON.parse(await fs.readFile(new URL('../data/processed/student_housing_buildings.json',import.meta.url),'utf8')).buildings;
const now=Date.parse('2026-09-26T00:10:00.000Z');
const targetIds=['domain','domain-diemen','student-experience','xior-karspeldreef','xior-naritaweg'];
function fixture(){
 const state={enabled:true,settings:{interval:60},sites:{}},histories={};
 for(const id of targetIds){
  const plan={sourceId:id==='student-experience'?'7_10':'001',roomTypeId:id==='student-experience'?'7':'001',academicTermId:id==='student-experience'?'10':null,name:'Synthetic type',status:'available',rent:'',evidence:'Synthetic fixture only'};
  const l=providers[id].normalize(plan,now);
  histories[id]=reduceObservation(emptyHistory(id),{provider:id,observed_at:l.observed_at,track_catalog:true,listings:[l]}).state;
  state.sites[id]={lastChecked:now,lastGood:now,tabId:1,plans:{type:{status:'available',checkedAt:now}},diagnostics:{status:'monitor_ok_available'}};
 }
 return {properties,targets:TARGETS,state,histories,now};
}
test('all five targets project stable entities without mutating input or claiming unproven trust',()=>{
 const input=fixture(),before=structuredClone(input),data=projectV0(input);
 assert.deepEqual(Object.keys(data),['contractVersion','buildings','monitorStatus','roomTypes','listings','history']);
 assert.equal(data.contractVersion,'0');assert.equal(data.monitorStatus.length,5);assert.equal(data.listings.length,5);assert.equal(data.roomTypes.length,5);
 assert.ok(data.monitorStatus.every(m=>m.status==='EXPERIMENTAL'));assert.ok(data.listings.every(l=>!l.current_available&&l.unit_id===null&&l.rent===null));
 assert.deepEqual(input,before);
 assert.equal(data.roomTypes.find(r=>r.provider==='student-experience').source_id,'7');
 assert.equal(data.listings.find(r=>r.provider==='student-experience').source_id,'7_10');
 assert.equal(data.listings.find(r=>r.monitor_id==='domain-diemen').provider,'domain');
 assert.ok(data.history.every(e=>e.source_url===null));
});
test('conservative precedence: offline, known failure, stale/empty samples and experimental',()=>{
 const x=fixture();x.state.sites.domain.paused=true;x.state.sites['domain-diemen'].lastGood=now-999999;
 x.state.sites['student-experience'].plans={};
 const result=projectV0(x);assert.deepEqual(result.monitorStatus.filter(m=>['domain','domain-diemen','student-experience'].includes(m.monitor_id)).map(m=>m.status),['ERROR','ERROR','ERROR']);
 x.state.enabled=false;assert.ok(projectV0(x).monitorStatus.every(m=>m.status==='OFFLINE'));
});
test('proof never overrides experimental registry, unknown, uncertainty or future sample',()=>{
 const x=fixture();x.verifiedTargets=targetIds;
 assert.equal(projectV0(x).monitorStatus.find(m=>m.monitor_id==='domain').status,'VERIFIED');
 assert.equal(projectV0(x).monitorStatus.find(m=>m.monitor_id==='xior-karspeldreef').status,'EXPERIMENTAL');
 x.state.sites.domain.plans.type.status='unknown';assert.equal(projectV0(x).monitorStatus.find(m=>m.monitor_id==='domain').status,'EXPERIMENTAL');
 x.state.sites.domain.lastGood=now+1;assert.equal(projectV0(x).monitorStatus.find(m=>m.monitor_id==='domain').status,'ERROR');
 const r=Object.values(x.histories['domain-diemen'].listings)[0];r.uncertain_since=r.listing.observed_at;
 assert.equal(projectV0(x).listings.find(l=>l.monitor_id==='domain-diemen').current_available,false);
});
test('read service reads a selected snapshot once, returns full retained events and never writes',async()=>{
 const x=fixture();let calls=0;
 const snapshot={housingWatchV1:x.state,privateProfile:{passport:'not exposed'}};
 const h=x.histories.domain,first=h.events[0];h.events=Array.from({length:12},(_,i)=>({...first,event_id:'domain:'+(i+1),sequence:i+1}));
 for(const [id,hist] of Object.entries(x.histories))snapshot['housingHistoryV1:'+id]=hist;
 const before=structuredClone(snapshot);
 const data=await readV0Service({area:{get:async keys=>{calls++;assert.ok(!keys.includes('privateProfile'));return snapshot;}},loadProperties:async()=>properties,now});
 assert.equal(calls,1);assert.equal(data.history.filter(e=>e.monitor_id==='domain').length,12);assert.deepEqual(snapshot,before);
 assert.ok(!JSON.stringify(data).includes('passport'));
});
test('normalizes legacy price labels safely and preserves raw fields/conflicts',()=>{
 const x=fixture(),l=Object.values(x.histories['xior-karspeldreef'].listings)[0].listing;
 l.rent_basis='observed_unit';l.available_date=null;l.available_from='2026-10-01';l.surface_area=25;l.size_m2=30;
 const row=projectV0(x).listings.find(l=>l.monitor_id==='xior-karspeldreef');
 assert.equal(row.rent_basis,'advertised_floorplan');assert.equal(row.source_values.rent_basis,'observed_unit');
 assert.equal(row.available_date,null);assert.equal(row.surface_area,25);assert.ok(row.projection_issues.length>=2);
});
test('unknown building, malformed stream and duplicate events reject instead of silently losing history',()=>{
 const x=fixture(),h=x.histories.domain;
 h.events.push(h.events[0]);assert.throws(()=>projectV0(x),/Duplicate history/);h.events.pop();
 Object.values(h.listings)[0].listing.building_id='missing';Object.values(h.listings)[0].listing.building='missing';assert.throws(()=>projectV0(x),/Unresolved/);
});
test('public client sends read only, rejects disconnected/invalid responses and imports no adapters',async()=>{
 const oldLocation=globalThis.location,oldChrome=globalThis.chrome;
 try{
  globalThis.location={protocol:'chrome-extension:'};let calls=[];
  const data=projectV0(fixture());globalThis.chrome={runtime:{sendMessage:async msg=>{calls.push(msg);return data;}}};
  assert.deepEqual(await readV0(),data);assert.deepEqual(calls,[{type:'housing-data-v0'}]);
  globalThis.chrome.runtime.sendMessage=async()=>({error:'Disconnected'});await assert.rejects(readV0(),/Disconnected/);
  globalThis.chrome.runtime.sendMessage=async()=>({});await assert.rejects(readV0(),/Invalid V0/);
  const source=await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/model/v0-client.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/from ['"].*(?:providers|monitoring|history\/)/);
 }finally{globalThis.location=oldLocation;globalThis.chrome=oldChrome;}
});

test('archived campus history remains identifiable with lower-confidence name fallback',()=>{
 const x=fixture(),l=providers.campus.normalize({name:'Historical synthetic room',status:'unknown',rent:''},now);
 x.histories.campus=reduceObservation(emptyHistory('campus'),{provider:'campus',observed_at:l.observed_at,listings:[l]}).state;
 const data=projectV0(x),row=data.listings.find(l=>l.provider==='campus');
 assert.equal(row.building_id,'campus-diemen');assert.equal(row.current_available,false);
 assert.equal(data.roomTypes.find(r=>r.provider==='campus').identity_basis,'normalized_room_type_name');
 assert.ok(!data.monitorStatus.some(m=>m.monitor_id==='campus'));
});
test('unit parent identity and source identifiers survive projection without inventing room numbers',()=>{
 const x=fixture(),l=providers.domain.normalize({sourceId:'001',roomTypeId:'001',roomTypeName:'Synthetic parent',entityType:'unit',providerListingId:'unit-native-1',name:'Observed unit label',status:'unknown',rent:''},now);
 x.histories.domain=reduceObservation(emptyHistory('domain'),{provider:'domain',observed_at:l.observed_at,listings:[l]}).state;
 const row=projectV0(x).listings.find(l=>l.monitor_id==='domain');
 assert.equal(row.unit_id,'unit-native-1');assert.equal(row.room_type_id,'domain-south-east:room-type:id:001');assert.equal(row.rent_basis,'observed_unit');assert.equal(row.source_values.rent_basis,'advertised_floorplan');
});

test('localhost client requests only read-v0 and never starts monitoring',async()=>{
 const oldLocation=globalThis.location,oldWindow=globalThis.window,oldChrome=globalThis.chrome;
 const listeners=new Set(),actions=[],data=projectV0(fixture());
 try{
  globalThis.location={protocol:'http:',origin:'http://127.0.0.1:8765',pathname:'/gis.html'};
  globalThis.chrome=undefined;
  globalThis.window={addEventListener:(type,fn)=>listeners.add(fn),removeEventListener:(type,fn)=>listeners.delete(fn),postMessage:(m,origin)=>{
   actions.push(m.action);queueMicrotask(()=>{for(const fn of listeners)fn({source:globalThis.window,origin,data:{channel:'housing-local-response',id:m.id,result:data}});});
  }};
  assert.deepEqual(await readV0(),data);assert.deepEqual(actions,['read-v0']);assert.equal(listeners.size,0);
 }finally{globalThis.location=oldLocation;globalThis.window=oldWindow;globalThis.chrome=oldChrome;}
});

test('explicit conflicting building identity is never silently replaced by name matching',()=>{
 const x=fixture();Object.values(x.histories.domain.listings)[0].listing.building_id='wrong-building';
 assert.throws(()=>projectV0(x),/Unresolved V0 building/);
});
test('checked-in five-target example is valid and explicitly synthetic',async()=>{
 const {validateV0}=await import('../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js');
 const example=JSON.parse(await fs.readFile(new URL('../docs/read-v0-example.json',import.meta.url),'utf8'));
 for(const [key,entity] of Object.entries({buildings:'Building',monitorStatus:'MonitorStatus',roomTypes:'RoomType',listings:'Listing',history:'HistoryEvent'}))for(const row of example[key])validateV0(entity,row);
 assert.equal(example.monitorStatus.length,5);assert.equal(example.listings.length,5);
 assert.ok(example.roomTypes.every(r=>r.name==='SYNTHETIC EXAMPLE ONLY'));
});
test('new monitor zero timestamps are not observations on 1970-01-01',()=>{
 const input=fixture();
 input.state.sites['domain-diemen']={tabId:123,lastGood:0,lastChecked:0,plans:{}};
 const m=projectV0(input).monitorStatus.find(m=>m.monitor_id==='domain-diemen');
 assert.equal(m.last_success,null);assert.equal(m.last_checked,null);
 assert.equal(m.status,'ERROR');
});
