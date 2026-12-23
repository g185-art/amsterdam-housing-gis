// Compare documented room types, never live inventory or a personal entitlement decision.
const known=v=>Number.isFinite(v)&&v>=0;
const ranges=(min,max)=>known(min)?{min,max:known(max)&&max>=min?max:null}:null;
const cents=n=>Math.round(n*100)/100;
export function monthlyTotal(room){
 const rent=ranges(room.rent_min,room.rent_max);
 if(!rent)return null;
 if(room.rent_basis==='advertised_inclusive_starting_price')return rent; // already includes provider-listed costs
 if(!['advertised_starting_price','advertised_rent_excl_service_costs'].includes(room.rent_basis))return null;
 const service=ranges(room.service_cost_min,room.service_cost_max);
 if(!service)return null; // unknown costs cannot be treated as zero
 return {min:cents(rent.min+service.min),max:rent.max!==null&&service.max!==null?cents(rent.max+service.max):null};
}
export function allowanceClass(room){
 if(room.allowance_claim===false)return 'excluded';
 if(room.private_kitchen===false||room.private_bathroom===false)return 'unknown';
 if(room.allowance_claim===true||room.allowance_condition)return 'conditional';
 return 'unknown';
}
export function adultCapacity(room){
 if(room.capacity_conflict||['detail_criteria_conflict','loft_limit_unclear'].includes(room.capacity_restriction))return null;
 if(room.capacity_restriction==='two_adults_two_children')return known(room.capacity_adults)?room.capacity_adults:null;
 return known(room.capacity_adults)?room.capacity_adults:known(room.capacity)?room.capacity:null;
}
export function areaMinimum(room){return known(room.size_m2)?room.size_m2:known(room.size_min_m2)?room.size_min_m2:null;}
export function budgetMinimum(room,basis){return basis==='rent'?(known(room.rent_min)?room.rent_min:null):monthlyTotal(room)?.min??null;}
export const newRoomFilters=()=>({budget:'',basis:'total',area:'',adults:'',allowance:'',sort:''});
export const hasRoomFilters=f=>Boolean(f.budget||f.area||f.adults||f.allowance);
function meets(value,threshold,test){return threshold===''||Number.isFinite(Number(threshold))&&known(value)&&test(value,Number(threshold));}
export function matchesRoom(room,f){
 return meets(budgetMinimum(room,f.basis),f.budget,(v,n)=>v<=n)&&
  meets(areaMinimum(room),f.area,(v,n)=>v>=n)&&
  meets(adultCapacity(room),f.adults,(v,n)=>v>=n)&&
  (!f.allowance||allowanceClass(room)===f.allowance);
}
export function roomSortValue(room,f){
 switch(f.sort){
  case 'budget':return budgetMinimum(room,f.basis);
  case 'area':return areaMinimum(room)!==null?-areaMinimum(room):null;
  case 'adults':return adultCapacity(room)!==null?-adultCapacity(room):null;
  default:return null;
 }
}
export const compareRoomValues=(a,b)=>a===null?(b===null?0:1):b===null?-1:a-b;
export function matchingRooms(rooms,f){
 const filtered=(rooms||[]).filter(r=>matchesRoom(r,f));
 return f.sort?filtered.sort((a,b)=>compareRoomValues(roomSortValue(a,f),roomSortValue(b,f))):filtered;
}
export function buildingSortValue(rooms,f){
 const values=matchingRooms(rooms,f).map(r=>roomSortValue(r,f)).filter(v=>v!==null);
 return values.length?Math.min(...values):null;
}
