import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {mergeCatalogFacts} from '../outputs/Amsterdam-Housing-Watch/model/catalog-facts.js';
import {createWebsiteClient} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
import worker from '../edge/worker.mjs';
const base=JSON.parse(await readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url),'utf8'));
const now=Date.parse('2026-12-24T00:00:00Z'), room=base.profiles['domain-south-east'].catalogRooms.find(x=>x.id.endsWith('1101762'));
const fact={building_id:'domain-south-east',room_id:room.id,field:'rent_min',value:1120.39,source:room.rent_source_url,checked_at:'2026-12-23T00:00:00Z'};
const snap={version:1,facts:[fact]};
test('overlay changes brochure field only, retains canonical source and other rooms',()=>{
 const d=mergeCatalogFacts(base,snap,now),r=d.profiles['domain-south-east'].catalogRooms.find(x=>x.id===room.id);
 assert.equal(r.rent_min,1120.39);assert.equal(room.rent_min,1111.39);assert.equal(r.source_checked_at,room.source_checked_at);assert.equal(r.refreshedFacts.rent_min.source,room.rent_source_url);assert.deepEqual(d.buildings,base.buildings);
});
test('unknown, stale, other sources, fields and duplicate patches fail closed',()=>{
 for(const x of [{...fact,field:'availability',value:true},{...fact,checked_at:'2026-10-01T00:00:00Z'},{...fact,source:'https://example.com'},{...fact,building_id:'xior-brinktoren'},{...fact,field:'capacity',value:1.5}]){
  assert.deepEqual(mergeCatalogFacts(base,{version:1,facts:[x]},now),base);
 }
 assert.throws(()=>mergeCatalogFacts(base,{version:1,facts:[fact,fact]},now),/Duplicate/);
});
test('read-only Worker route without dedicated KV is unavailable, configured route returns snapshot',async()=>{
 const url='https://test.invalid/api/catalog-facts';
 assert.equal((await worker.fetch(new Request(url),{})).status,503);
 assert.equal((await worker.fetch(new Request(url,{method:'POST'}),{})).status,405);
 const res=await worker.fetch(new Request(url),{CATALOG_FACTS:{get:async key=>{assert.equal(key,'catalog-facts-v1');return JSON.stringify(snap)}}});assert.equal(res.status,200);assert.deepEqual(await res.json(),snap);
});
test('website client only fetches opt-in same-origin endpoint',async()=>{
 const calls=[];
 const fetcher=async url=>{calls.push(String(url));return {ok:true,json:async()=>String(url).endsWith('config.json')?{catalogFactsEndpoint:'/api/catalog-facts'}:snap}};
 const c=createWebsiteClient({fetcher,location:{href:'https://test.invalid/',protocol:'https:'}});
 // Use current time only if snapshot is fresh relative to actual execution.
 const d=await c.readCatalogFacts(base);assert.equal(calls[1],'https://test.invalid/api/catalog-facts');assert.equal(d.buildings.length,18);
});

test('review catalog separates historical rent from current and maps verified fees and 43 conditional statements',()=>{
 const rooms=Object.values(base.profiles).flatMap(p=>p.catalogRooms||[]);
 assert.equal(rooms.length,81);
 assert.equal(rooms.filter(r=>Number.isFinite(r.rent_min)).length,34);
 assert.equal(rooms.filter(r=>Number.isFinite(r.historical_rent_min)).length,27);
 assert.equal(rooms.filter(r=>Number.isFinite(r.service_cost_min)).length,21);
 assert.equal(rooms.filter(r=>r.allowance_condition).length,43);
 const ndsm=base.profiles['se-ndsm'].catalogRooms;
 assert.equal(ndsm.length,17);
 assert.ok(ndsm.every(r=>r.rent_min===null&&r.historical_rent_effective_from==='2025-02-01'));
});
test('service cost and conditional allowance use exact sources; conflicting occupancy stays unknown',()=>{
 const r=base.profiles['domain-diemen'].catalogRooms.find(x=>x.id.endsWith('1106315'));
 assert.equal(r.capacity,null);assert.equal(r.capacity_conflict,true);
 const d=mergeCatalogFacts(base,{version:1,facts:[
  {building_id:'domain-diemen',room_id:r.id,field:'capacity',value:2,source:r.source_url,checked_at:'2026-12-23T00:00:00Z'},
  {building_id:'domain-diemen',room_id:r.id,field:'service_cost_min',value:250,source:r.service_cost_source_url,checked_at:'2026-12-23T00:00:00Z'},
  {building_id:'domain-diemen',room_id:r.id,field:'allowance_condition',value:'personal_conditions',source:r.allowance_source_url,checked_at:'2026-12-23T00:00:00Z'}
 ]},now).profiles['domain-diemen'].catalogRooms.find(x=>x.id===r.id);
 assert.equal(d.capacity,null);assert.equal(d.service_cost_min,250);assert.equal(d.allowance_condition,'personal_conditions');
});

test('lowest room price change updates directory/overview summary atomically',()=>{
 const r=base.profiles['domain-south-east'].catalogRooms.find(x=>x.id.endsWith('1101569'));
 const f={building_id:'domain-south-east',room_id:r.id,field:'rent_min',value:r.rent_min+10,source:r.rent_source_url||r.source_url,checked_at:'2026-12-23T00:00:00Z',rent_basis:r.rent_basis};
 const d=mergeCatalogFacts(base,{version:1,facts:[f]},now),updated=d.profiles[f.building_id].catalogRooms.find(x=>x.id===r.id);
 assert.equal(updated.rent_min,f.value);
 assert.equal(d.buildings.find(b=>b.building_id===f.building_id).rent_min,Math.min(...d.profiles[f.building_id].catalogRooms.map(x=>x.rent_min)));
 assert.equal(updated.rent_verified_at,f.checked_at);
 assert.equal(d.profiles[f.building_id].catalogRentSummary.knownRooms,10);
 assert.deepEqual(d.buildings.filter(b=>b.building_id!==f.building_id),base.buildings.filter(b=>b.building_id!==f.building_id));
});
test('historical prices require newer explicit dated range on canonical source; original historical evidence remains',()=>{
 const r=base.profiles['se-ndsm'].catalogRooms.find(x=>x.historical_rent_min!=null&&x.rent_min==null);
 assert.ok(r);
 const f={building_id:'se-ndsm',room_id:r.id,source:r.rent_source_url||r.source_url,checked_at:'2026-12-23T00:00:00Z',rent_basis:'advertised_rent_excl_service_costs',effective_from:'2026-07-01'};
 const lo={...f,field:'rent_min',value:910},hi={...f,field:'rent_max',value:980};
 for(const facts of [[lo],[{...lo,effective_from:'2025-02-01'},{...hi,effective_from:'2025-02-01'}],[lo,{...hi,effective_from:'2026-08-01'}],[lo,{...hi,value:900}],[{...lo,rent_basis:undefined,effective_from:undefined},{...hi,rent_basis:undefined,effective_from:undefined}]]){
   assert.equal(mergeCatalogFacts(base,{version:1,facts},now).profiles[f.building_id].catalogRooms.find(x=>x.id===r.id).rent_min,null);
 }
 const d=mergeCatalogFacts(base,{version:1,facts:[lo,hi]},now),rr=d.profiles[f.building_id].catalogRooms.find(x=>x.id===r.id);
 assert.equal(rr.rent_min,910);assert.equal(rr.rent_max,980);assert.equal(rr.historical_rent_min,r.historical_rent_min);
 assert.equal(rr.refreshedFacts.rent_min.effective_from,'2026-07-01');
 assert.equal(d.buildings.find(b=>b.building_id===f.building_id).rent_min,910);
});
test('previously unknown prices require explicit basis; do not mix inclusive and base summaries',()=>{
 const id='domain-south-east',b=structuredClone(base),r=b.profiles[id].catalogRooms[0];r.rent_min=null;r.rent_max=null;r.rent_basis=null;
 const f={building_id:id,room_id:r.id,source:r.rent_source_url||r.source_url,field:'rent_min',value:750,checked_at:'2026-12-23T00:00:00Z'};
 assert.equal(mergeCatalogFacts(b,{version:1,facts:[f]},now).profiles[id].catalogRooms[0].rent_min,null);
 const d=mergeCatalogFacts(b,{version:1,facts:[{...f,rent_basis:'advertised_inclusive_starting_price'}]},now);
 assert.equal(d.profiles[id].catalogRooms[0].rent_min,750);
 assert.equal(d.buildings.find(x=>x.building_id===id).rent_min,null); // cannot compare mixed price bases
});
