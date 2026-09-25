import {SITES} from '../config.js';
// Chrome adapter: read-only access to existing monitor history. Never schedules providers.
import {readHistory} from '../history/service.js';
import {buildGISData} from './data.js';
import {loadRegistry} from './registry.js';
export async function geocodeProperties(){
 // Legacy message retained; coordinates now come from the reviewed registry.
 return (await loadRegistry()).map(p=>({property_id:p.id,...p.geocode,status:p.geocode?'ok':'unlocated'}));
}
export async function getGISData(){
 const histories={},errors={},properties=await loadRegistry();
 const value=await chrome.storage.local.get('housingWatchV1');
 const state=value.housingWatchV1 || {enabled:false,settings:{interval:60},sites:{}};
 await Promise.all(Object.keys(SITES).map(async provider=>{
  try{histories[provider]=await readHistory(provider);}catch(e){errors[provider]=String(e.message||e);}
 }));
 return buildGISData({properties,histories,state,errors});
}
