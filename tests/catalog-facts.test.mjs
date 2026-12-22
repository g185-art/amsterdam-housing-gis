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
