import {TARGETS} from '../providers/registry.js';

export function validateRooms(target,rooms){
 const building=TARGETS[target]?.building_id;
 if(!building||(!TARGETS[target].active&&!TARGETS[target].localOnly)||!Array.isArray(rooms)||rooms.length>200||
    rooms.some(id=>typeof id!=='string'||id.length>512||!id.startsWith(building+':room-type:')||
      !/^(id|name):[^\s]+$/.test(id.slice(building.length+':room-type:'.length))))throw Error('Invalid room selection');
 return [...new Set(rooms)];
}
export function validateFocus(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid preferences');
 return Object.fromEntries(Object.entries(value).map(([target,rule])=>{
   if(typeof rule?.enabled!=='boolean')throw Error('Invalid preference');
   return [target,{enabled:rule.enabled,rooms:validateRooms(target,rule.rooms)}];
 }));
}
export function matchesFocus(rule,room){
 return !rule||(rule.enabled===true&&(!rule.rooms?.length||rule.rooms.includes(room)));
}
