import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlanner,campuses} from '../outputs/Amsterdam-Housing-Watch/model/room-planner.js';
import {websiteFixture} from './helpers/website-fixture.mjs';
const catalog=JSON.parse(readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url)));
const now=Date.parse('2026-12-24T18:00:00Z');
const a='domain-south-east:type:1101569',b='domain-diemen:type:1106316';
const open=(opts={})=>createPlanner(catalog,{now,...opts});
const memory=()=>({getItem(){return this.raw;},setItem(k,v){this.raw=v;}});
test('independent favorites, saved filters, reset and safe storage fallback',()=>{
 const storage=memory(),p=open({storage});
 p.favorite(a);p.favorite('domain-diemen');
 p.filter({savedOnly:true,query:'Studio',mode:'watchAuto',maxMonthly:70000,secret:'never persist'});
 assert.deepEqual(open({storage}).list().map(x=>x.id),[a]);
 assert.ok(!storage.raw.includes('never persist'));
 p.resetFilters();assert.equal(p.list().length,81);
 assert.deepEqual(p.favorites.rooms,[a]);
 p.favorite(a,false);assert.deepEqual(open({storage}).favorites.buildings,['domain-diemen']);
 assert.throws(()=>p.favorite('missing'));
 assert.equal(open({storage:{getItem(){throw Error();},setItem(){throw Error();}}}).persistent,false);
});
test('compare 2–3 distinct IDs with room fees, separate checks and unknowns last',()=>{
 const p=open(),third=p.list().find(r=>r.included).id;
 const [x,y,z]=p.compare([a,b,third]);
 assert.equal(x.monthly.low,67182);assert.equal(x.charges.high,17383);
 assert.equal(y.monthly.low,142000);assert.equal(y.feeCheckedAt,'2026-12-23');
 assert.equal(y.rentCheckedAt,'2026-12-23');assert.equal(y.feeScope,'room');
 assert.equal(z.monthly.low,z.rent);assert.equal(z.charges,null);
 for(const ids of [[a],[a,a],[a,'bad'],[a,b,third,'four']])assert.throws(()=>p.compare(ids));
 for(const sort of ['asc','desc']){
  const rows=p.filter({sort});
  assert.equal(rows.filter(r=>r.monthly).length,31);
  assert.ok(rows.slice(31).every(r=>!r.monthly));
  const values=rows.slice(0,31).map(r=>r.monthly.low);
  assert.deepEqual(values,[...values].sort((a,b)=>sort==='asc'?a-b:b-a));
 }
 assert.equal(open({now:now+100*86400000}).filter({maxMonthly:500000}).length,0);
});
test('campus estimates require coordinates and respect commute limits',()=>{
 const p=open();assert.equal(campuses.length,3);
 const missing=p.list().find(r=>r.buildingId==='xior-brinktoren');
 for(const {id} of campuses){
  assert.equal(missing.commute[id],null);
  const rows=p.filter({campus:id,maxBikeMinutes:60});
  assert.ok(rows.length>0&&rows.every(r=>r.commute[id].estimated&&r.commute[id].bikeMinutes<=60));
 }
});
test('only verified fresh evidence for the specific room changes availability',()=>{
 const snapshot=websiteFixture(now),l=snapshot.listings.find(x=>x.monitor_id==='domain');
 l.room_type_id=a.replace(':type:',':room-type:id:');
 const read=()=>open({snapshot}).compare([a,b])[0].availability;
 assert.equal(read(),'available');
 assert.equal(open({snapshot,now:now+86400000}).compare([a,b])[0].availability,'unknown');
 l.current_available=false;l.availability_status='unavailable';
 assert.equal(read(),'unavailable');
 l.entity_type='unit';assert.equal(read(),'unknown');
 l.entity_type='floorplan';l.observation_fresh=false;assert.equal(read(),'unknown');
 assert.ok(open().list().every(r=>r.availability==='unknown'));
});
test('price drops require opt-in, comparable newer prices, persistent acknowledgement',()=>{
 const storage=memory(),p=open({storage});
 assert.throws(()=>p.track(a));
 p.favorite(a);p.track(a);
 const next=structuredClone(catalog),room=next.profiles['domain-south-east'].catalogRooms.find(r=>r.id===a);
 const load=()=>createPlanner(next,{storage,now});
 room.rent_min=480;assert.deepEqual(load().alerts,[]);
 room.rent_verified_at='2026-12-24';
 assert.deepEqual(load().alerts,[{id:a,from:49820,to:48000,at:'2026-12-24'}]);
 assert.equal(load().alerts.length,1);load().dismiss(a);assert.deepEqual(load().alerts,[]);
 room.rent_min=400;room.rent_verified_at='2026-12-25';assert.deepEqual(load().alerts,[]);
 load().favorite(a,false);assert.deepEqual(load().favorites.tracked,[]);
});
test('reference amounts use cents and unreadable stores are never overwritten',()=>{
 const old=open().list().find(r=>r.id==='se-amstel:type:studio-1');
 assert.equal(old.reference.min,67400);assert.equal(old.reference.max,77400);
 assert.equal(old.monthly,null);
 let writes=0;
 for(const getItem of [()=>'{',()=>{throw Error('permission denied');}]){
  const p=open({storage:{getItem,setItem(){writes++;}}});p.favorite(a);
  assert.equal(p.persistent,false);
 }
 assert.equal(writes,0);
});
test('an unchanged later confirmation keeps an unread price drop until dismissed',()=>{
 const storage=memory(),p=open({storage});
 p.favorite(a);p.track(a);
 const next=structuredClone(catalog),r=next.profiles['domain-south-east'].catalogRooms.find(x=>x.id===a);
 const load=()=>createPlanner(next,{storage,now:now+86400000});
 r.rent_min=488.20;r.rent_verified_at='2026-12-24';
 const first=load().alerts;assert.equal(first.length,1);
 r.rent_verified_at='2026-12-25';assert.deepEqual(load().alerts,first);
 load().dismiss(a);assert.deepEqual(load().alerts,[]);
});
