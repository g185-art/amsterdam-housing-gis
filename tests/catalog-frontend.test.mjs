import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {monthlyTotal,allowanceClass,adultCapacity,matchesRoom,newRoomFilters,matchingRooms,buildingSortValue} from '../outputs/Amsterdam-Housing-Watch/website/room-search.js';
import {createWebsiteClient} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
const base=JSON.parse(await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url),'utf8'));
const standard=base.profiles['domain-south-east'].catalogRooms.find(r=>r.id.endsWith('1101569'));
const now=Date.parse('2026-12-24T00:00:00Z');
const snap={version:1,generated_at:'2026-12-23T12:00:00Z',facts:[{building_id:'domain-south-east',room_id:standard.id,field:'rent_min',source:standard.rent_source_url||standard.source_url,value:520.2,checked_at:'2026-12-23T12:00:00Z'}]};
test('published totals add separate known charges but do not double-count inclusive prices or assume unknown fees zero',()=>{
 assert.deepEqual(monthlyTotal(standard),{min:671.82,max:null});
 assert.deepEqual(monthlyTotal({rent_min:800,rent_max:850,rent_basis:'advertised_rent_excl_service_costs',service_cost_min:100,service_cost_max:120}),{min:900,max:970});
 assert.deepEqual(monthlyTotal({rent_min:800,rent_max:850,rent_basis:'advertised_inclusive_starting_price',service_cost_min:100}),{min:800,max:850});
 assert.equal(monthlyTotal({rent_min:100,rent_basis:'advertised_starting_price'}),null);
 assert.equal(monthlyTotal({historical_rent_min:100}),null);
});
test('room filters use known minimum area, adult limits, provider conditional statements, and exact matching within the same room',()=>{
 const f={...newRoomFilters(),budget:'680',area:'20',adults:'1',allowance:'conditional'};
 assert.equal(matchesRoom(standard,f),true);
 assert.equal(matchesRoom({...standard,service_cost_min:null},f),false);
 assert.equal(matchesRoom({...standard,size_min_m2:null,size_m2:null},f),false);
 assert.equal(matchesRoom({...standard,capacity:null,capacity_conflict:true},f),false);
 assert.equal(matchesRoom({...standard,allowance_claim:false},f),false);
 assert.equal(allowanceClass({allowance_claim:true,private_kitchen:false}),'unknown');
 assert.equal(adultCapacity({capacity:4,capacity_adults:2,capacity_restriction:'two_adults_two_children'}),2);
 assert.equal(adultCapacity({capacity:2,capacity_conflict:true}),null);
 assert.equal(matchingRooms([{...standard,rent_min:1000},{...standard,capacity:null}],f).length,0);
 assert.equal(matchesRoom({...standard,service_cost_min:null},{...f,basis:'rent'}),true);
});
test('comparison places unknown costs after known costs and does not change source order when sorting is off',()=>{
 const rooms=[{name:'Unknown'},{...standard,name:'Priced'},{...standard,rent_min:500,name:'Higher'}];
 assert.deepEqual(matchingRooms(rooms,newRoomFilters()).map(r=>r.name),['Unknown','Priced','Higher']);
 const f={...newRoomFilters(),sort:'budget'};
 assert.deepEqual(matchingRooms(rooms,f).map(r=>r.name),['Priced','Higher','Unknown']);
 assert.equal(buildingSortValue(rooms,f),671.82);
});
test('latest valid sync survives a temporary endpoint failure, revalidates cached facts on reload and respects authoritative withdrawal/disable',async()=>{
 let state='ok';
 const fetcher=async url=>{
  if(String(url).endsWith('config.json'))return new Response(JSON.stringify(state==='disabled'?{}:{catalogFactsEndpoint:'/api/catalog-facts'}));
  if(state==='fail')throw Error('network down');
  return new Response(JSON.stringify(state==='withdrawn'?{version:1,generated_at:'2026-12-23T12:00:00Z',facts:[]}:snap));
 };
 const client=()=>createWebsiteClient({fetcher,location:{href:'https://housing.test/',protocol:'https:'}});
 const initial=await client().readCatalogFactsWithStatus(base,{now});assert.equal(initial.status,'fresh');assert.ok(initial.cache);
 const rent=c=>c.profiles['domain-south-east'].catalogRooms.find(r=>r.id===standard.id).rent_min;
 assert.equal(rent(initial.catalog),520.2);
 state='fail';const stale=await client().readCatalogFactsWithStatus(base,{now:now+60000,cached:JSON.parse(JSON.stringify(initial.cache))});
 assert.equal(stale.status,'stale');assert.equal(stale.receivedAt,now);assert.equal(rent(stale.catalog),520.2);
 const bad=structuredClone(initial.cache);bad.snapshot.facts[0].source='https://another.example';
 assert.equal((await client().readCatalogFactsWithStatus(base,{now,cached:bad})).status,'unavailable');
 assert.equal((await client().readCatalogFactsWithStatus(base,{now:now+31*86400000,cached:initial.cache})).status,'unavailable');
 state='withdrawn';const withdrawn=await client().readCatalogFactsWithStatus(base,{now:now+60000,cached:initial.cache});assert.equal(withdrawn.status,'empty');assert.equal(withdrawn.cache,null);assert.equal(rent(withdrawn.catalog),standard.rent_min);
 state='disabled';const disabled=await client().readCatalogFactsWithStatus(base,{now,cached:initial.cache});assert.equal(disabled.status,'disabled');assert.equal(disabled.cache,null);assert.equal(rent(disabled.catalog),standard.rent_min);
});
