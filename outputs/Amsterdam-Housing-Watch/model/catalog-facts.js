// Static brochure facts are independent of V0 observations and availability.
const fields=new Set(['rent_min','rent_max','size_m2','size_min_m2','size_max_m2','capacity','private_kitchen','private_bathroom','furnished','allowance_claim','allowance_condition','service_cost_min','service_cost_max']);
const booleans=new Set(['private_kitchen','private_bathroom','furnished','allowance_claim']);
const day=86400000;
function validValue(field,value){
 if(field==='allowance_condition')return ['personal_conditions','standard_long_contract'].includes(value);
 return booleans.has(field)?typeof value==='boolean':Number.isFinite(value)&&value>0&&value<(field==='capacity'?100:100000)&&(field!=='capacity'||Number.isInteger(value));
}
export function mergeCatalogFacts(base,snapshot,now=Date.now()){
 if(snapshot?.version!==1||!Array.isArray(snapshot.facts)||snapshot.facts.length>2000)throw Error('Invalid catalog facts snapshot');
 const result=structuredClone(base),rooms=new Map();
 for(const [id,p] of Object.entries(result.profiles))for(const room of p.catalogRooms||[])rooms.set(room.id,{id,room});
 const seen=new Set(),groups=new Map();
 for(const fact of snapshot.facts){
  const {field,value,source,checked_at,room_id,building_id}=fact||{},match=rooms.get(room_id);
  if(!match||match.id!==building_id||!fields.has(field)||!validValue(field,value))continue;
  const key=room_id+'|'+field,stamp=Date.parse(checked_at);
  if(seen.has(key))throw Error('Duplicate catalog fact');seen.add(key);
  if(!Number.isFinite(stamp)||stamp>now||now-stamp>30*day)continue;
  // Per-room canonical URL must match; do not allow a runtime source to silently relocate identity.
  const rentField=field==='rent_min'||field==='rent_max';
  const sourceField=rentField?'rent_source_url':field==='capacity'?'capacity_source_url':['allowance_claim','allowance_condition'].includes(field)?'allowance_source_url':['service_cost_min','service_cost_max'].includes(field)?'service_cost_source_url':null;
  const expected=match.room[sourceField]||match.room.source_url;
  if(source!==expected||typeof source!=='string'||!source.startsWith('https://')||field==='capacity'&&match.room.capacity_conflict)continue;
  if(rentField&&!['advertised_starting_price','advertised_rent_excl_service_costs','advertised_inclusive_starting_price'].includes(match.room.rent_basis))continue;
  if(field==='rent_max'&&match.room.rent_basis!=='advertised_rent_excl_service_costs')continue;
  if(stamp<Date.parse(match.room[rentField?'rent_verified_at':field==='capacity'?'capacity_verified_at':['allowance_claim','allowance_condition'].includes(field)?'allowance_verified_at':['service_cost_min','service_cost_max'].includes(field)?'service_cost_verified_at':field==='furnished'?'furnished_verified_at':null]||match.room.source_checked_at))continue;
  if(!groups.has(room_id))groups.set(room_id,[]);
  groups.get(room_id).push(fact);
 }
 for(const [id,updates] of groups){
  const {room}=rooms.get(id);const candidate={...room};
  for(const {field,value} of updates)candidate[field]=value;
  if(candidate.rent_max!=null&&candidate.rent_min>candidate.rent_max)continue;
  if(candidate.service_cost_max!=null&&candidate.service_cost_min>candidate.service_cost_max)continue;
  if(candidate.size_min_m2!=null&&candidate.size_max_m2!=null&&candidate.size_min_m2>candidate.size_max_m2)continue;
  if(updates.some(x=>x.field==='size_min_m2'||x.field==='size_max_m2')&&candidate.size_min_m2!==candidate.size_max_m2){
   if(updates.some(x=>x.field==='size_m2'))continue;
   candidate.size_m2=null;
  }
  if(candidate.size_m2!=null&&((candidate.size_min_m2!=null&&candidate.size_m2<candidate.size_min_m2)||(candidate.size_max_m2!=null&&candidate.size_m2>candidate.size_max_m2)))continue;
  Object.assign(room,candidate,{refreshedFacts:Object.fromEntries(updates.map(x=>[x.field,{checked_at:x.checked_at,source:x.source}]))});
 }
 return result;
}
