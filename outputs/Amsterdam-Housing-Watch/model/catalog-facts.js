// Static brochure facts are independent of V0 observations and availability.
const fields=new Set(['rent_min','rent_max','size_m2','size_min_m2','size_max_m2','capacity','private_kitchen','private_bathroom','furnished','allowance_claim','allowance_condition','service_cost_min','service_cost_max']);
const booleans=new Set(['private_kitchen','private_bathroom','furnished','allowance_claim']);
const day=86400000;
const rentBases=new Set(['advertised_starting_price','advertised_rent_excl_service_costs','advertised_inclusive_starting_price']);
const isRent=f=>f==='rent_min'||f==='rent_max';
const isFee=f=>f==='service_cost_min'||f==='service_cost_max';
function feePair(updates){
 const lo=updates.find(x=>x.field==='service_cost_min'),hi=updates.find(x=>x.field==='service_cost_max');
 return lo&&hi&&lo.source===hi.source&&lo.checked_at===hi.checked_at&&lo.fee_conflict===hi.fee_conflict&&lo.value<=hi.value?[lo,hi]:null;
}
function syncBuildingFees(result,id){
 const p=result.profiles[id],rows=p.catalogRooms||[];
 const priced=rows.filter(r=>Number.isFinite(r.service_cost_min)&&Number.isFinite(r.service_cost_max));
 if(!priced.length)return;
 p.service_cost_min=Math.min(...priced.map(r=>r.service_cost_min));
 p.service_cost_max=Math.max(...priced.map(r=>r.service_cost_max));
 const dates=priced.map(r=>r.service_cost_verified_at||r.source_checked_at).filter(x=>Number.isFinite(Date.parse(x))).sort();
 p.catalogServiceCostSummary={scope:'room-range',knownRooms:priced.length,totalRooms:rows.length,lastCheckedAt:dates.at(-1)||null};
}
function effectiveDate(value,stamp,now){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const d=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(d)&&new Date(d).toISOString().slice(0,10)===value&&d<=stamp&&Math.floor((stamp-d)/day)<=365&&Math.floor((now-d)/day)<=365;
}
function rentPatchAllowed(room,fact,stamp,now){
 const existing=room.rent_basis, hasPrice=Number.isFinite(room.rent_min),historical=room.historical_rent_effective_from;
 const basis=fact.rent_basis??(hasPrice?existing:null);
 if(!rentBases.has(basis)||existing!=null&&existing!==basis)return false;
 if(fact.field==='rent_max'&&basis!=='advertised_rent_excl_service_costs')return false;
 if(fact.effective_from!=null&&!effectiveDate(fact.effective_from,stamp,now))return false;
 if(!hasPrice&&(!fact.rent_basis||room.historical_rent_min!=null&&(!historical||!fact.effective_from||fact.effective_from<=historical)))return false;
 if(historical&&fact.effective_from&&fact.effective_from<=historical)return false;
 return true;
}
function syncBuildingRent(result,buildingId){
 // Preserve the frozen V0 building shape and never combine all-inclusive and base prices.
 const p=result.profiles[buildingId],b=result.buildings.find(x=>x.building_id===buildingId);
 const priced=(p?.catalogRooms||[]).filter(r=>Number.isFinite(r.rent_min));
 if(!b||!priced.length)return;
 const basis=new Set(priced.map(r=>r.rent_basis));
 if(basis.size!==1||!rentBases.has(priced[0].rent_basis)){b.rent_min=null;b.rent_max=null;return;}
 b.rent_min=Math.min(...priced.map(r=>r.rent_min));
 b.rent_max=priced.every(r=>Number.isFinite(r.rent_max))?Math.max(...priced.map(r=>r.rent_max)):null;
 const dates=priced.map(r=>r.rent_verified_at||r.source_checked_at).filter(x=>Number.isFinite(Date.parse(x))).sort();
 p.catalogRentSummary={basis:priced[0].rent_basis,knownRooms:priced.length,totalRooms:p.catalogRooms.length,lastCheckedAt:dates.at(-1)||null};
}
function validValue(field,value){
 if(field==='allowance_condition')return ['personal_conditions','standard_long_contract'].includes(value);
 return booleans.has(field)?typeof value==='boolean':Number.isFinite(value)&&value>0&&value<(field==='capacity'?100:100000)&&(field!=='capacity'||Number.isInteger(value));
}
export function mergeCatalogFacts(base,snapshot,now=Date.now()){
 if(snapshot?.version!==1||!Array.isArray(snapshot.facts)||snapshot.facts.length>2000)throw Error('Invalid catalog facts snapshot');
 const result=structuredClone(base),rooms=new Map();
 for(const [id,p] of Object.entries(result.profiles))for(const room of p.catalogRooms||[])rooms.set(room.id,{id,room});
 const seen=new Set(),groups=new Map(),buildingFees=new Map();
 for(const fact of snapshot.facts){
  const {field,value,source,checked_at,room_id,building_id}=fact||{},match=rooms.get(room_id);
  if(fact?.scope==='building'){
   const p=result.profiles[building_id],b=result.buildings.find(x=>x.building_id===building_id),stamp=Date.parse(checked_at);
   if(room_id!==null||b?.provider!=='xior'||!p||!isFee(field)||!validValue(field,value)||source!==p.housing_source_url||typeof source!=='string'||!source.startsWith('https://www.xiorstudenthousing.eu/')||![null,true,false,undefined].includes(fact.fee_conflict)||!Number.isFinite(stamp)||stamp>now||now-stamp>30*day||stamp<Date.parse(p.source_checked_at))continue;
   const key='building|'+building_id+'|'+field;
   if(seen.has(key))throw Error('Duplicate catalog fact');seen.add(key);
   if(!buildingFees.has(building_id))buildingFees.set(building_id,[]);
   buildingFees.get(building_id).push(fact);continue;
  }
  if(fact?.scope!=null&&fact.scope!=='room')continue;
  if(!match||match.id!==building_id||!fields.has(field)||!validValue(field,value))continue;
  const key=room_id+'|'+field,stamp=Date.parse(checked_at);
  if(seen.has(key))throw Error('Duplicate catalog fact');seen.add(key);
  if(!Number.isFinite(stamp)||stamp>now||now-stamp>30*day)continue;
  // Per-room canonical URL must match; do not allow a runtime source to silently relocate identity.
  const rentField=isRent(field);
  const sourceField=rentField?'rent_source_url':field==='capacity'?'capacity_source_url':['allowance_claim','allowance_condition'].includes(field)?'allowance_source_url':['service_cost_min','service_cost_max'].includes(field)?'service_cost_source_url':null;
  const expected=match.room[sourceField]||match.room.source_url;
  if(source!==expected||typeof source!=='string'||!source.startsWith('https://')||field==='capacity'&&match.room.capacity_conflict)continue;
  if(rentField&&!rentPatchAllowed(match.room,fact,stamp,now))continue;
  if(stamp<Date.parse(match.room[rentField?'rent_verified_at':field==='capacity'?'capacity_verified_at':['allowance_claim','allowance_condition'].includes(field)?'allowance_verified_at':['service_cost_min','service_cost_max'].includes(field)?'service_cost_verified_at':field==='furnished'?'furnished_verified_at':null]||match.room.source_checked_at))continue;
  if(!groups.has(room_id))groups.set(room_id,[]);
  groups.get(room_id).push(fact);
 }
 const priceBuildings=new Set(),feeBuildings=new Set();
 for(const [id,rawUpdates] of groups){
  const {room,id:buildingId}=rooms.get(id);const candidate={...room};
  // Dated price tables and new range prices must be upgraded together; reject half a price.
  const rentUpdates=rawUpdates.filter(x=>isRent(x.field));
  const min=rentUpdates.find(x=>x.field==='rent_min'),max=rentUpdates.find(x=>x.field==='rent_max');
  let useRent=true;
  if(rentUpdates.some(x=>x.effective_from!=null)||rentUpdates.some(x=>(x.rent_basis||room.rent_basis)==='advertised_rent_excl_service_costs')){
   useRent=!!(min&&max&&min.source===max.source&&min.checked_at===max.checked_at&&min.rent_basis===max.rent_basis&&min.effective_from===max.effective_from&&min.value<=max.value);
  }
  let updates=useRent?rawUpdates:rawUpdates.filter(x=>!isRent(x.field));
  const pairedFees=feePair(updates.filter(x=>isFee(x.field)));
  if(!pairedFees||(pairedFees[0].source.startsWith('https://www.xiorstudenthousing.eu/')&&pairedFees[0].value!==pairedFees[1].value))updates=updates.filter(x=>!isFee(x.field));
  if(!updates.length)continue;
  for(const {field,value} of updates)candidate[field]=value;
  const latestRent=updates.find(x=>x.field==='rent_min')||updates.find(x=>x.field==='rent_max');
  if(latestRent){
   if(latestRent.rent_basis)candidate.rent_basis=latestRent.rent_basis;
   candidate.rent_source_url=latestRent.source;candidate.rent_verified_at=latestRent.checked_at;
  }
  for(const u of updates){
   if(u.field==='capacity')candidate.capacity_verified_at=u.checked_at;
   if(u.field==='furnished')candidate.furnished_verified_at=u.checked_at;
   if(u.field==='service_cost_min'||u.field==='service_cost_max')candidate.service_cost_verified_at=u.checked_at;
   if(u.field==='allowance_claim'||u.field==='allowance_condition')candidate.allowance_verified_at=u.checked_at;
  }
  if(candidate.rent_max!=null&&candidate.rent_min>candidate.rent_max)continue;
  if(candidate.service_cost_max!=null&&candidate.service_cost_min>candidate.service_cost_max)continue;
  if(candidate.size_min_m2!=null&&candidate.size_max_m2!=null&&candidate.size_min_m2>candidate.size_max_m2)continue;
  if(updates.some(x=>x.field==='size_min_m2'||x.field==='size_max_m2')&&candidate.size_min_m2!==candidate.size_max_m2){
   if(updates.some(x=>x.field==='size_m2'))continue;
   candidate.size_m2=null;
  }
  if(candidate.size_m2!=null&&((candidate.size_min_m2!=null&&candidate.size_m2<candidate.size_min_m2)||(candidate.size_max_m2!=null&&candidate.size_m2>candidate.size_max_m2)))continue;
  Object.assign(room,candidate,{refreshedFacts:Object.fromEntries(updates.map(x=>[x.field,{checked_at:x.checked_at,source:x.source,...(x.effective_from?{effective_from:x.effective_from}:{})}]))});
  if(latestRent)priceBuildings.add(buildingId);
  if(updates.some(x=>isFee(x.field)))feeBuildings.add(buildingId);
 }
 for(const id of priceBuildings)syncBuildingRent(result,id);
 for(const id of feeBuildings)syncBuildingFees(result,id);
 for(const [id,raw] of buildingFees){
  const pair=feePair(raw);if(!pair)continue;
  const [lo,hi]=pair,p=result.profiles[id];
  p.service_cost_min=lo.value;p.service_cost_max=hi.value;
  p.catalogServiceCostSummary={scope:'building',lastCheckedAt:lo.checked_at,source:lo.source,feeConflict:lo.fee_conflict??null};
  // A residence-wide schedule cannot prove individual fees when amounts vary
  // or the provider's component breakdown conflicts. Retire stale exact per-room
  // charges sourced from that same schedule; never assign general ranges to rooms.
  for(const r of p.catalogRooms||[]){
   if(r.service_cost_source_url!==lo.source)continue;
   if(lo.value===hi.value&&lo.fee_conflict!==true&&r.service_cost_min===lo.value&&r.service_cost_max===hi.value)continue;
   r.service_cost_min=null;r.service_cost_max=null;r.service_cost_verified_at=null;
   r.service_cost_scope_unknown=true;
   if(r.refreshedFacts)for(const k of ['service_cost_min','service_cost_max'])delete r.refreshedFacts[k];
  }
 }
 return result;
}
