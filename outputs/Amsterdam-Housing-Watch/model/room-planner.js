// UI-independent read model. Currency values are integer EUR cents.
import {monthlyCost,priceTrust} from '../gis/budget.js';
import {distanceMeters} from '../gis/spatial.js';
import {freshMonitor} from './website-client.js';
import {watchMode} from './watch-mode.js';
import {campuses} from './campuses.js';

export const plannerKey='ahi.room-planner.v1';
export {campuses};

function commute(building,campus){
 const metres=distanceMeters(building,campus);
 if(metres===null)return null;
 // Planning assumptions only. No routing, ferries, lights or live traffic.
 const km=metres/1000*1.25;
 return {straightMetres:Math.round(metres),bikeMinutes:Math.ceil(km*60/15),
  walkMinutes:Math.ceil(km*60/4.8),estimated:true};
}

function availability(buildingId,roomId,snapshot,now){
 if(watchMode(buildingId)!=='watchAuto'||!snapshot)return 'unknown';
 const monitors=snapshot.monitorStatus.filter(m=>m.building_id===buildingId);
 if(monitors.length!==1)return 'unknown';
 const m=monitors[0];
 if(m.status!=='VERIFIED'||!freshMonitor(m,now))return 'unknown';
 const rows=snapshot.listings.filter(l=>l.building_id===buildingId&&l.monitor_id===m.monitor_id&&
  l.room_type_id===roomId.replace(':type:',':room-type:id:'));
 const current=l=>l.observation_fresh===true&&Date.parse(l.observed_at)<=now&&
  now-Date.parse(l.observed_at)<=m.freshness_threshold_ms&&Date.parse(l.observed_at)>=Date.parse(m.last_success)&&
  Date.parse(l.observed_at)<=Date.parse(m.evaluated_at);
 if(rows.some(l=>current(l)&&l.current_available===true&&l.availability_status==='available'))return 'available';
 // Neither an empty response nor one unavailable unit establishes a sold-out type.
 if(rows.some(l=>l.entity_type==='floorplan'&&!l.academic_term_id)&&
  rows.every(l=>current(l)&&l.current_available===false&&l.availability_status==='unavailable'))return 'unavailable';
 return 'unknown';
}

function checked(value,now){
 const stamp=Date.parse(value);
 return Number.isFinite(stamp)&&stamp<=now?value:null;
}
function project(b,p,r,snapshot,now){
 const trust=priceTrust(p,r,now);
 const rentCheckedAt=checked(r.price_checked_at||r.rent_verified_at||r.source_checked_at,now);
 const included=r.rent_basis==='advertised_inclusive_starting_price';
 const specific=r.fee_scope==='room'&&Number.isFinite(r.monthly_fee_min)&&Number.isFinite(r.monthly_fee_max);
 const fees=specific?{...p,service_cost_min:r.monthly_fee_min,service_cost_max:r.monthly_fee_max}:p;
 const cost=monthlyCost(fees,r);
 const rent=Number.isFinite(r.rent_min)?Math.round(100*r.rent_min):null;
 const charges=included?null:cost?{low:Math.round(100*fees.service_cost_min),high:Math.round(100*fees.service_cost_max)}:null;
 const eligible=trust==='published'&&rentCheckedAt&&now-Date.parse(rentCheckedAt)<=90*86400000;
 return {
  id:r.id,buildingId:b.building_id,building:b.name,provider:b.provider,room:r.name,
  area:[r.size_min_m2,r.size_max_m2],capacity:r.capacity,furnished:r.furnished,
  privateKitchen:r.private_kitchen,privateBathroom:r.private_bathroom,
  rent,rentMax:Number.isFinite(r.rent_max)?Math.round(100*r.rent_max):null,
  basis:r.rent_basis,included,charges,monthly:eligible?cost:null,trust,
  rentCheckedAt,feeCheckedAt:included?rentCheckedAt:checked(r.fee_checked_at,now),
  feeScope:included?'included':specific?'room':'building',feeSource:included?r.source_url:r.fee_source_url,
  buildingCheckedAt:checked(p.source_checked_at,now),source:r.rent_source_url||r.source_url,
  reference:r.reference_rent?{...r.reference_rent,
   min:Number.isFinite(r.reference_rent.min)?Math.round(100*r.reference_rent.min):null,
   max:Number.isFinite(r.reference_rent.max)?Math.round(100*r.reference_rent.max):null}:null,
  mode:watchMode(b.building_id),
  availability:availability(b.building_id,r.id,snapshot,now),
  commute:Object.fromEntries(campuses.map(c=>[c.id,commute(b,c)]))
 };
}

const defaults={query:'',provider:'',mode:'',availability:'',maxMonthly:null,sort:'asc',savedOnly:false,campus:'',maxBikeMinutes:null};
function filters(raw,buildings){
 const f={...defaults};
 if(typeof raw?.query==='string')f.query=raw.query.trim().slice(0,160);
 if(buildings.some(b=>b.provider===raw?.provider))f.provider=raw.provider;
 if(buildings.some(b=>watchMode(b.building_id)===raw?.mode))f.mode=raw.mode;
 if(['available','unavailable','unknown'].includes(raw?.availability))f.availability=raw.availability;
 if(campuses.some(c=>c.id===raw?.campus))f.campus=raw.campus;
 if(f.campus&&Number.isSafeInteger(raw.maxBikeMinutes)&&raw.maxBikeMinutes>=0)f.maxBikeMinutes=raw.maxBikeMinutes;
 if(Number.isSafeInteger(raw?.maxMonthly)&&raw.maxMonthly>=0)f.maxMonthly=raw.maxMonthly;
 if(raw?.sort==='desc')f.sort='desc';
 f.savedOnly=raw?.savedOnly===true;
 return f;
}

function quote(row){
 if(!row.monthly||row.rent<=0||!row.rentCheckedAt)return null;
 return {rent:row.rent,at:row.rentCheckedAt,basis:row.basis,source:row.source};
}

// Pass a validated V0 snapshot. Rebuild on snapshot/catalog refresh and expiry.
export function createPlanner(catalog,{storage,snapshot=null,now=Date.now()}={}){
 const buildings=catalog.buildings;
 const buildingIds=new Set(buildings.map(b=>b.building_id));
 const rows=buildings.flatMap(b=>{
  const p={...catalog.profiles[b.building_id],id:b.building_id};
  return p.catalogRooms.map(r=>project(b,p,r,snapshot,now));
 });
 const byId=new Map(rows.map(r=>[r.id,r]));
 if(byId.size!==rows.length)throw Error('Duplicate room ID');
 let data={},persistent=false,writable=!!storage;
 try{
  const raw=storage?.getItem(plannerKey);
  if(raw!=null){
   const parsed=JSON.parse(raw);
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))data=parsed;
   else writable=false;
  }
 }catch{writable=false;} // Never replace an unreadable store with empty preferences.
 const valid=(list,index)=>new Set(Array.isArray(list)?list.filter(id=>index.has(id)):[]);
 const savedBuildings=valid(data.buildings,buildingIds),savedRooms=valid(data.rooms,byId);
 const tracked=valid(data.tracked,savedRooms);
 let search=filters(data.search,buildings);
 const prices=new Map(),drops=new Map();
 function save(){
  if(!writable)return;
  const state={buildings:[...savedBuildings],rooms:[...savedRooms],tracked:[...tracked],
   search,prices:Object.fromEntries(prices),drops:Object.fromEntries(drops)};
  try{storage?.setItem(plannerKey,JSON.stringify(state));persistent=!!storage;}catch{persistent=false;}
 }
 for(const id of tracked){
  const old=data.prices?.[id],next=quote(byId.get(id)),drop=data.drops?.[id];
  const prior=Number.isSafeInteger(old?.rent)&&old.rent>0&&checked(old.at,now)&&
   typeof old.source==='string'&&typeof old.basis==='string';
  if(prior)prices.set(id,{rent:old.rent,at:old.at,basis:old.basis,source:old.source});
  if(!next)continue;
  const comparable=prior&&old.basis===next.basis&&old.source===next.source;
  if(comparable&&old.rent===next.rent&&drop?.to===next.rent&&
   Number.isSafeInteger(drop.from)&&drop.from>next.rent&&checked(drop.at,now))
   drops.set(id,{id,from:drop.from,to:next.rent,at:drop.at});
  if(comparable&&Date.parse(next.at)<=Date.parse(old.at))continue;
  if(comparable&&old.rent>next.rent)drops.set(id,{id,from:old.rent,to:next.rent,at:next.at});
  prices.set(id,next);
 }
 save();
 function room(id){
  if(!byId.has(id))throw RangeError('Unknown room');
  return byId.get(id);
 }
 function list(){
  const f=search;
  return rows.filter(r=>
   (!f.query||[r.building,r.room,r.provider].join(' ').toLowerCase().includes(f.query.toLowerCase()))&&
   (!f.provider||r.provider===f.provider)&&(!f.mode||r.mode===f.mode)&&
   (!f.availability||r.availability===f.availability)&&
   (!f.savedOnly||savedRooms.has(r.id)||savedBuildings.has(r.buildingId))&&
   (f.maxMonthly===null||r.monthly?.low<=f.maxMonthly)&&
   (f.maxBikeMinutes===null||r.commute[f.campus]?.bikeMinutes<=f.maxBikeMinutes)
  ).sort((a,b)=>{
   if(!a.monthly||!b.monthly)return Number(!!b.monthly)-Number(!!a.monthly);
   return (a.monthly.low-b.monthly.low)*(f.sort==='desc'?-1:1);
  });
 }
 return {
  get persistent(){return persistent;},
  get favorites(){return {buildings:[...savedBuildings],rooms:[...savedRooms],tracked:[...tracked]};},
  get search(){return {...search};},
  get alerts(){return [...drops.values()].map(x=>({...x}));},
  favorite(id,on=true){
   const set=buildingIds.has(id)?savedBuildings:savedRooms;
   if(set===savedRooms)room(id);
   if(on)set.add(id);
   else{set.delete(id);tracked.delete(id);prices.delete(id);drops.delete(id);}
   save();
  },
  track(id,on=true){
   const next=quote(room(id));
   if(on&&!savedRooms.has(id))throw RangeError('Save room before tracking');
   if(!on){tracked.delete(id);prices.delete(id);drops.delete(id);}
   else if(!tracked.has(id)){tracked.add(id);if(next)prices.set(id,next);}
   save();
  },
  dismiss(id){drops.delete(id);save();},
  filter(patch){search=filters({...search,...patch},buildings);save();return list();},
  resetFilters(){search={...defaults};save();return list();},
  list,
  compare(ids){
   if(!Array.isArray(ids)||ids.length<2||ids.length>3||new Set(ids).size!==ids.length)
    throw RangeError('Select two or three distinct rooms');
   return ids.map(room);
  }
 };
}
