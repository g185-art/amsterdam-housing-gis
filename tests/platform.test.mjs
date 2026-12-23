import test from 'node:test';
import assert from 'node:assert/strict';
import {DOMParser} from 'linkedom';
import {providers,getProvider} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {targetNames,expectedURL,SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
import {HistoryRepository,HISTORY_PREFIX} from '../outputs/Amsterdam-Housing-Watch/history/repository.js';
const time=n=>new Date(Date.UTC(2026,8,14,10,n)).toISOString();
const plan=(status='available',rent='€ 498')=>({sourceId:'1101569',name:'Standard Studio',status,rent,evidence:status});
const listing=(n=0,status='available',rent='€ 498')=>providers.domain.normalize(plan(status,rent),time(n));
const obs=(n,rows,error=null,provider='domain')=>({provider,observed_at:time(n),listings:rows,error,max_gap_ms:180000});
function next(state,n,status='available',rent='€ 498') {return reduceObservation(state,obs(n,[listing(n,status,rent)])).state;}
const area=()=>{const data={};return {data,get:async key=>structuredClone({[key]:data[key]}),set:async value=>Object.assign(data,structuredClone(value))};};
test('provider registry retains legacy URLs/targets and rejects unconfigured providers',()=>{
 assert.deepEqual(Object.keys(providers),['domain','campus','domain-diemen','student-experience','xior-brinktoren','xior-karspeldreef','xior-naritaweg']);assert.throws(()=>getProvider('xior'));
 assert.equal(targetNames('domain',{}).length,1);assert.equal(targetNames('campus',{campusMode:'all'}).length,3);
 assert.equal(targetNames('campus',{campusMode:'basic'})[0],'Furnished Student Apartment - 1 Person');
 for(const id of Object.keys(providers)){assert.ok(providers[id].matches(SITES[id].url+(SITES[id].url.includes('?')?'&x=1':'?x=1')));assert.ok(expectedURL(SITES[id].url,id));assert.equal(providers[id].matches('https://example.com'),false);}
});
test('native floorplan ID and honest nullable unified schema',()=>{
 const l=listing();assert.equal(l.listing_id,'domain:floorplan:id:1101569');assert.equal(l.unit_id,null);assert.equal(l.entity_type,'floorplan');assert.equal(l.rent,498);
 for(const k of ['address','latitude','longitude','surface_area','service_cost','available_date'])assert.equal(l[k],null);
 assert.equal(providers.domain.normalize({...plan(),name:'Renamed'},time(1)).listing_id,l.listing_id);
 const a=providers.campus.normalize({...plan(),sourceId:undefined},time(0));assert.match(a.listing_id,/campus:floorplan:name:/);assert.notEqual(a.listing_id,l.listing_id);
 assert.equal(a.city,'Diemen');assert.throws(()=>providers.domain.normalize({...plan(),status:'invented'},time(0)));
});
test('currency parsing preserves ranges, rejects ambiguous formats and never invents zero',()=>{
 const p=globalThis.HousingListing.price;
 assert.deepEqual(p('€ 621 - € 906 /MO'),{rent:null,rent_min:621,rent_max:906});
 assert.equal(p('€ 1,200.50').rent,1200.5);assert.equal(p('€498.20').rent,498.2);
 for(const label of ['', 'Contact us','€ 498,20','€ 906 - € 621','From €498'])assert.equal(p(label).rent,null);
});
test('adapter DOM to normalized listing keeps synthetic availability distinct from actual unit inventory',()=>{
 const doc=new DOMParser().parseFromString('<html><body><div id="floorPlanDataContainer"><div id="FP_Detail_1101569"><h2 data-selenium-id="FloorPlanName">Standard Studio</h2><div data-selenium-id="Rent_1">€498</div><div data-selenium-id="Apply_1"><a>Select Apartment</a></div></div></div></body></html>','text/html');
 const adapter=providers.domain,r=adapter.parse(doc),l=adapter.normalize(r.plans[0],time(0));
 assert.equal(l.availability_status,'available');assert.equal(l.source_id,'1101569');assert.equal(l.unit_id,null);
});
test('five domain events, episode durations and duplicate state compression',()=>{
 let s=next(emptyHistory('domain'),0,'unavailable');assert.equal(s.events.length,0);
 s=next(s,1);s=next(s,2);s=next(s,3,'available','€ 520');
 let changed=listing(4,'available','€ 520');changed.available_date='2026-10-01';s=reduceObservation(s,obs(4,[changed])).state;
 changed={...changed,observed_at:time(5),available_date:'2026-10-02'};s=reduceObservation(s,obs(5,[changed])).state;
 s=next(s,6,'unavailable','€ 520');s=next(s,7,'unavailable','€ 520');s=next(s,8,'available','€ 520');
 assert.deepEqual(s.events.map(e=>e.type),['NEW_LISTING','PRICE_CHANGED','AVAILABILITY_DATE_CHANGED','LISTING_REMOVED','LISTING_RETURNED']);
 const record=Object.values(s.listings)[0];assert.equal(record.listing.first_seen,time(0));assert.equal(record.listing.last_seen,time(8));
 assert.equal(record.episodes.length,2);assert.equal(record.episodes[0].closed_at,time(6));assert.equal(record.episodes[0].observed_duration_ms,4*60000);
 assert.equal(record.episodes[0].start_is_left_censored,false);assert.equal(s.coverage[0].samples,9);
 assert.equal(new Set(s.events.map(e=>e.event_id)).size,5);
});
test('error, missing floorplan and unknown never remove or return a confirmed listing',()=>{
 let s=next(emptyHistory('domain'),0);s=reduceObservation(s,obs(1,[],'verification')).state;
 assert.equal(Object.values(s.listings)[0].listing.last_seen,time(0));
 s=reduceObservation(s,obs(2,[])).state;s=next(s,3,'unknown');s=next(s,4);
 assert.deepEqual(s.events.map(e=>e.type),['NEW_LISTING']);
 const r=Object.values(s.listings)[0];assert.equal(r.episodes[0].has_observation_gap,true);assert.equal(r.episodes[0].start_is_left_censored,true);
 s=next(s,5,'unavailable');assert.equal(s.events.at(-1).type,'LISTING_REMOVED');
});
test('long collection gap creates a coverage boundary and flags episode uncertainty',()=>{
 let s=next(emptyHistory('domain'),0);s=next(s,20);assert.equal(s.coverage.length,2);assert.equal(s.coverage[1].gap_before,true);
 assert.equal(Object.values(s.listings)[0].episodes[0].has_observation_gap,true);
});
test('missing numeric fields are evidence changes, not price changes',()=>{
 let s=next(emptyHistory('domain'),0);s=next(s,1,'available','Contact us');s=next(s,2);
 assert.deepEqual(s.events.map(e=>e.type),['NEW_LISTING']);assert.equal(Object.values(s.listings)[0].versions.length,3);
});
test('stale/replayed observations ignored; duplicate identities, bad dates and coordinates rejected atomically',()=>{
 const s=next(emptyHistory('domain'),1);assert.equal(reduceObservation(s,obs(0,[])).state,s);assert.equal(reduceObservation(s,obs(1,[])).state,s);
 assert.throws(()=>reduceObservation(s,obs(2,[listing(2),listing(2)])),/duplicate/);
 assert.throws(()=>globalThis.HousingListing.validate({...listing(),available_date:'2026-02-30'}));
 assert.throws(()=>globalThis.HousingListing.validate({...listing(),latitude:91,longitude:4}));
 assert.equal(s.events.length,1);
});
test('persistent repository survives restart and serializes concurrent writes per provider',async()=>{
 const storage=area(),repo=new HistoryRepository(storage);
 await Promise.all([repo.record(obs(0,[listing(0)])),repo.record(obs(1,[listing(1)]))]);
 const restarted=new HistoryRepository(storage),s=await restarted.read('domain');assert.equal(s.events.length,1);assert.equal(s.revision,2);
 await restarted.record(obs(2,[listing(2,'unavailable')]));assert.equal((await repo.read('domain')).events.length,2);
 assert.deepEqual(Object.keys(storage.data),[HISTORY_PREFIX+'domain']);
});
test('storage rejection preserves data and does not poison another provider or future retry',async()=>{
 const storage=area(),repo=new HistoryRepository(storage);await repo.record(obs(0,[listing(0)]));const original=structuredClone(storage.data);
 const set=storage.set;storage.set=async v=>{if(Object.hasOwn(v,HISTORY_PREFIX+'domain'))throw Error('quota');return set(v);};
 await assert.rejects(repo.record(obs(1,[listing(1,'unavailable')])),/quota/);
 await repo.record(obs(1,[providers.campus.normalize(plan(),time(1))],null,'campus'));
 assert.deepEqual(storage.data[HISTORY_PREFIX+'domain'],original[HISTORY_PREFIX+'domain']);
 storage.set=set;await repo.record(obs(2,[listing(2,'unavailable')]));assert.equal((await repo.read('domain')).events.length,2);
 const tiny=new HistoryRepository(storage,{maxBytes:10});await assert.rejects(tiny.record(obs(3,[listing(3)])),/容量/);
 assert.equal((await repo.read('domain')).events.length,2);
});


test('enabled synchronization queues history changes together and retains them across restart',async()=>{
 const storage=area();storage.data.housingSyncQueueV1={enabled:true,instanceId:'fixture-instance',nextSequence:1,records:[]};
 const repo=new HistoryRepository(storage);
 await Promise.all([repo.record(obs(0,[listing(0)])),repo.record(obs(1,[providers.campus.normalize(plan(),time(1))],null,'campus'))]);
 const restarted=new HistoryRepository(storage);
 assert.equal((await restarted.read('domain')).revision,1);
 assert.deepEqual(storage.data.housingSyncQueueV1.records.map(r=>r.id),['fixture-instance:1','fixture-instance:2']);
 assert.equal(storage.data.housingSyncQueueV1.records[0].observation.observed_at,time(0));
});
test('failed persistence does not advance history or queued observation',async()=>{
 const storage=area();storage.data.housingSyncQueueV1={enabled:true,instanceId:'fixture',nextSequence:1,records:[]};
 const repo=new HistoryRepository(storage);storage.set=async()=>{throw Error('quota');};
 await assert.rejects(repo.record(obs(0,[listing(0)])),/quota/);
 assert.equal(storage.data.housingSyncQueueV1.nextSequence,1);
 assert.equal(storage.data[HISTORY_PREFIX+'domain'],undefined);
});
