import test from 'node:test';import assert from 'node:assert/strict';
import {ACTIVE_SITES,SITES,expectedURL} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {transition} from '../outputs/Amsterdam-Housing-Watch/state.js';
import {buildGISData} from '../outputs/Amsterdam-Housing-Watch/gis/data.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
import {parseRegistry} from '../outputs/Amsterdam-Housing-Watch/gis/registry.js';
import fs from 'node:fs';
test('only five supported buildings are scheduled and OC remains available as an archive',()=>{
 assert.deepEqual(Object.values(ACTIVE_SITES).map(p=>p.building_id).sort(),['domain-diemen','domain-south-east','se-minervahaven','xior-karspeldreef','xior-naritaweg']);
 assert.ok(SITES.campus);assert.equal(ACTIVE_SITES.campus,undefined);
 assert.equal(expectedURL('https://studentexperience.com/studios?locationId=8&los=shortstay','student-experience'),false);
 assert.equal(expectedURL('https://studentexperience.com/studios?locationId=2&los=shortstay&academicTermId=1646','student-experience'),false);
});
test('a newly observed bookable unit triggers once, cosmetic changes do not',()=>{
 const p={status:'available',providerListingId:'403157'};
 assert.equal(transition(p,{...p,providerListingId:'403158'}).event,'available');
 assert.equal(transition(p,{...p,fingerprint:'nonce changed'}).event,null);
});
for(const [key,adapter] of Object.entries(ACTIVE_SITES))test(key+' historical changes and missing observations are isolated and deduplicated',()=>{
 let state=emptyHistory(key),n=0;
 const observe=(plans,error=null)=>{const at=new Date(++n*60000).toISOString();state=reduceObservation(state,{provider:key,observed_at:at,listings:plans.map(p=>adapter.normalize(p,at)),error}).state;};
 const p={name:'Synthetic type A',sourceId:'1',roomTypeId:'1',academicTermId:'1',status:'available',rent:'€ 1000'};
 observe([p]);observe([p]);assert.equal(state.events.filter(e=>e.type==='NEW_LISTING').length,1);
 observe([p,{...p,sourceId:'2',name:'Synthetic type B'}]);assert.equal(state.events.filter(e=>e.type==='NEW_LISTING').length,2);
 observe([{...p,rent:'€ 1100'}]);assert.ok(state.events.some(e=>e.type==='PRICE_CHANGED'));
 observe([{...p,availableDate:'2026-10-01'}]);observe([{...p,availableDate:'2026-10-02'}]);assert.ok(state.events.some(e=>e.type==='AVAILABILITY_DATE_CHANGED'));
 observe([{...p,status:'unavailable'}]);assert.ok(state.events.some(e=>e.type==='LISTING_REMOVED'));
 observe([p]);assert.ok(state.events.some(e=>e.type==='LISTING_RETURNED'));
 observe([]);assert.ok(Object.values(state.listings).every(r=>r.uncertain_since));
 observe([],'verification');assert.equal(state.coverage.at(-1).status,'error');
});
test('GIS uses per-building health, preserves unknowns and excludes archived OC from live inventory',()=>{
 const now=Date.now(),at=new Date(now).toISOString(),histories={};
 for(const id of ['domain','domain-diemen','student-experience'])histories[id]=reduceObservation(emptyHistory(id),{provider:id,observed_at:at,listings:[SITES[id].normalize({sourceId:'1',name:'Synthetic',status:'available',rent:'€ 900'},at)]}).state;
 const properties=parseRegistry(JSON.parse(fs.readFileSync('gis/exports/student_housing.geojson')));
 const state={enabled:true,settings:{interval:60},sites:{domain:{lastGood:now},'domain-diemen':{lastGood:now,paused:true},'student-experience':{lastGood:now}}};
 const data=buildGISData({histories,properties,state,now});
 assert.equal(data.properties.find(p=>p.id==='domain-south-east').availability_status,'available');
 assert.equal(data.properties.find(p=>p.id==='domain-diemen').availability_status,'unknown');
 assert.equal(data.properties.find(p=>p.id==='xior-brinktoren').available_floorplan_count,null);
 assert.equal(data.properties.find(p=>p.id==='se-minervahaven').availability_status,'available');
 assert.match(data.properties.find(p=>p.id==='domain-diemen').allocation_note,/legacy waiting-list/);
});
