import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from 'linkedom';
import '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import '../outputs/Amsterdam-Housing-Watch/providers/our-domain-diemen.js';
const doc=html=>new DOMParser().parseFromString(`<html><body>${html}</body></html>`,'text/html');
const row=(id,name,label='Check availability 1',rent='€ 1.125 -to € 1.399 /MO')=>`<tr><td data-label="Floor Plan">${name}</td><td data-label="Rent">${rent}</td><td data-label="Availability"><button>${label}</button></td><td><img id="FP_Image_${id}"></td></tr>`;
const parse=html=>globalThis.HousingProviders['domain-diemen'].parse(doc(`<div id="floorPlanDataContainer"><table><tbody id="divFPRows">${html}</tbody></table></div>`));
test('Diemen discovers current room types and stable provider IDs',()=>{
 const r=parse(row('1113962','Superior Studio 1-person max. | Furnished')+row('1106316','Executive Studio | Furnished','Get Notified'));
 assert.equal(r.error,null);assert.equal(r.plans.length,2);assert.equal(r.plans[0].status,'available');assert.equal(r.plans[1].status,'unavailable');assert.equal(r.plans[0].sourceId,'1113962');
 const l=globalThis.HousingProviders['domain-diemen'].normalize(r.plans[0],0);
 assert.equal(l.building_id,'domain-diemen');assert.equal(l.rent_min,1125);assert.equal(l.rent_max,1399);assert.equal(l.rent,null);assert.equal(l.legacy_waitlist_exception,true);
});
test('Diemen fails closed for empty, duplicate and malformed tables',()=>{
 assert.equal(parse('').error,'structure');assert.equal(parse(row('1','A')+row('1','A')).error,'structure');
 assert.equal(globalThis.HousingProviders['domain-diemen'].parse(doc('broken')).error,'structure');
 assert.equal(parse(row('1','A','Check availability 0')).plans[0].status,'unknown');
 assert.equal(parse(row('1','A','Get Notified','')).plans[0].rent,'');
});
test('Diemen source identity survives a room type rename',()=>{
 const a=globalThis.HousingProviders['domain-diemen'];
 assert.equal(a.normalize(parse(row('1','A')).plans[0],0).listing_id,a.normalize(parse(row('1','B')).plans[0],1).listing_id);
});

import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
import {transition} from '../outputs/Amsterdam-Housing-Watch/state.js';
for(const key of ['domain','domain-diemen'])test(key+' history: new, repeat, price, date, removal, return and missing observation',()=>{
 const adapter=globalThis.HousingProviders[key];let state=emptyHistory(key);
 const sample=(n,status='available',rent='€ 1125',date='2026-10-01')=>{
  const at=new Date(n*60000).toISOString(),listing=adapter.normalize({sourceId:'1',name:'Observed type',status,rent,availableDate:date},at);
  state=reduceObservation(state,{provider:key,observed_at:at,listings:[listing]}).state;
 };
 sample(1);sample(2);sample(3,'available','€ 1200');sample(4,'available','€ 1200','2026-10-02');sample(5,'unavailable');sample(6);
 assert.deepEqual(state.events.map(e=>e.type),['NEW_LISTING','PRICE_CHANGED','AVAILABILITY_DATE_CHANGED','PRICE_CHANGED','AVAILABILITY_DATE_CHANGED','LISTING_REMOVED','LISTING_RETURNED']);
 const r=Object.values(state.listings)[0];assert.equal(r.listing.first_seen_at,new Date(60000).toISOString());
 state=reduceObservation(state,{provider:key,observed_at:new Date(7*60000).toISOString(),listings:[]}).state;
 assert.ok(Object.values(state.listings)[0].uncertain_since);
});
test('notification dedup ignores nonce/label changes and recovery from unknown',()=>{
 const a={status:'available',fingerprint:'nonce-one'};
 assert.equal(transition(a,{...a,fingerprint:'nonce-two'}).event,null);
 const uncertain=transition(a,{status:'unknown'}).next;
 assert.equal(transition(uncertain,a).event,null);
});
