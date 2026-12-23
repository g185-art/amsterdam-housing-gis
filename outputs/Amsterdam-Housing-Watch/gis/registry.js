import {buildingCost} from './budget.js';
import {ACTIVE_SITES} from '../config.js';
// Portable data layer: no Chrome APIs or manually maintained building geography.
import {insideRadius,validPoint} from './spatial.js';
import {CENTRUM} from './properties.js';
import {PROVIDER_REGISTRY,PRIMARY_PROVIDERS,TARGETS} from '../providers/registry.js';
export const PROVIDERS=PROVIDER_REGISTRY;
export {PRIMARY_PROVIDERS};
export const providerInfo=id=>PROVIDERS.find(p=>p.id===id) || {id,name:id,short:'?',color:'#738288'};
export function parseRegistry(collection){
 if(collection?.type!=='FeatureCollection'||!Array.isArray(collection.features))throw Error('楼宇 GeoJSON 格式无效');
 const ids=new Set();
 return collection.features.map(f=>{
  const p=f?.properties;
  if(f.type!=='Feature'||!p||typeof p.id!=='string'||f.id!==p.id||p.building_id!==p.id||ids.has(p.id)||!PROVIDERS.some(v=>v.id===p.provider)||typeof p.name!=='string')throw Error('楼宇标识或平台无效');
  ids.add(p.id);
  let geocode=null;
  if(f.geometry!==null){
   const c=f.geometry?.coordinates;
   if(f.geometry?.type!=='Point'||!Array.isArray(c)||c.length!==2||!validPoint({longitude:c[0],latitude:c[1]})||c[0]!==p.longitude||c[1]!==p.latitude)throw Error('楼宇坐标与 GeoJSON 不一致');
   geocode={status:'ok',longitude:c[0],latitude:c[1],source:p.coordinate_source,source_id:p.coordinate_record_id,geocoded_at:p.verified_at,precision:p.location_precision};
  }else if(p.latitude!==null||p.longitude!==null)throw Error('空几何不能带有坐标');
  const target=Object.values(TARGETS).find(t=>t.building_id===p.id);
  return {...p,monitor_supported:!!target?.monitoringSupported,building:p.name,geocode};
 });
}
export async function loadRegistry({fetcher=globalThis.fetch,url=new URL('./exports/student_housing.geojson',import.meta.url)}={}){
 const response=await fetcher(url,{cache:'no-store'});
 if(!response.ok)throw Error('楼宇资料无法加载：HTTP '+response.status);
 return parseRegistry(await response.json());
}
export function filterBuildings(rows,{providers=PROVIDERS.map(p=>p.id),radiusKm=null,maxRent=null,budgetCap=null,studentOnly=false,mixedOnly=false,monitorOnly=false}={}){
 return rows.filter(p=>providers.includes(p.provider)&&(!studentOnly||p.student_only===true)&&(!mixedOnly||p.student_only===false)&&(!monitorOnly||p.monitor_supported===true)
  &&(radiusKm===null||p.geocode&&insideRadius(p.geocode,CENTRUM,radiusKm))
  &&(budgetCap===null || buildingCost(p)?.low <= Math.round(budgetCap*100))
  &&(maxRent===null||Number.isFinite(p.rent_max)&&p.rent_max<=maxRent));
}
export function joinBuildingObservations(rows,features,health={}){
 return rows.map(p=>{
  const linked=p.monitor_supported?features.map(f=>f.properties).filter(l=>l.building_id===p.id&&l.provider===p.provider):[];
  const target=Object.values(ACTIVE_SITES).find(t=>t.building_id===p.id), h=target?health[target.id]:null;
  const types=linked.filter(l=>l.entity_type!=='unit');
  const fresh=types.filter(l=>l.observation_fresh),available=fresh.filter(l=>l.current_available);
  return {...p,monitor_key:target?.id || null,monitor_status:h?.status || 'stopped',last_attempted:h?.last_checked?new Date(h.last_checked).toISOString():null,allocation_mode:target?.allocation_mode || null,speed_sensitive:target?.speed_sensitive ?? null,allocation_note:target?.allocation_note || null,booking_url:target?.url || null,
   diagnostics:h?.diagnostics || null,last_meaningful_change:h?.last_meaningful_change || null,
   detected_room_types:types.map(l=>({id:l.room_type_id,name:l.room_type,status:l.observation_fresh?l.availability_status:'unknown',booking_url:l.booking_url,last_seen:l.last_seen,first_seen:l.first_seen,rent_raw:l.rent_raw,available_date:l.available_date,latest_event:l.recent_events?.at(-1) || null})),
   availability_status:available.length?'available':fresh.length&&fresh.length===types.length&&fresh.every(l=>l.availability_status==='unavailable')?'unavailable':'unknown',
   availability_count:h?.status==='healthy'?h?.diagnostics?.available_units ?? null:null,available_floorplan_count:fresh.length&&fresh.every(l=>l.availability_status!=='unknown')?available.length:null,
   last_checked:p.monitor_supported&&h?.last_good?new Date(h.last_good).toISOString():null};
 });
}
