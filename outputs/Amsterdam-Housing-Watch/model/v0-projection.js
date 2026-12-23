import {propertyFor} from '../gis/properties.js';
import {CONTRACT_VERSION,ENTITIES,roomTypeIdV0,validateV0,validateCurrentAvailabilityV0} from './data-contract-v0.js';
const iso=v=>v===null||v===undefined?null:new Date(v).toISOString();
const select=(entity,source)=>Object.fromEntries(Object.keys(ENTITIES[entity]).map(k=>[k,k==='contract_version'?CONTRACT_VERSION:source[k]??null]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fresh=(v,now,threshold)=>v!=null&&Number.isFinite(new Date(v).getTime())&&now-new Date(v).getTime()>=0&&now-new Date(v).getTime()<=threshold;
const sourceValues=l=>Object.fromEntries(['provider','source_id','room_type_id','unit_id','provider_listing_id','rent_basis','rent','rent_min','rent_max','surface_area','size_m2','available_date','available_from','first_seen','first_seen_at','last_seen','last_seen_at','observed_at','checked_at'].map(k=>[k,l[k]??null]));
function issues(l){
 return [['first_seen','first_seen_at'],['last_seen','last_seen_at'],['observed_at','checked_at'],['surface_area','size_m2'],['available_date','available_from']]
  .filter(([a,b])=>l[a]!=null&&l[b]!=null&&!same(l[a],l[b])).map(([a,b])=>`${a} differs from ${b}; ${a} retained`);
}
/** Pure, deterministic projection of ONE local stream. Never writes or calls adapters.
 * proof is a reviewed deployment qualification, never caller-controlled over the bridge.
 * Default empty: no target is silently promoted based on fixture tests alone. */
export function canonicalRoomId(l,targetId,buildingId){
 const native=l.room_type_id??(l.entity_type==='floorplan'&&targetId!=='student-experience'?l.source_id:null);
 const name=l.room_type_name||l.room_type;
 return native!=null||l.entity_type==='floorplan'&&name?roomTypeIdV0(buildingId,native,name):null;
}
export function projectV0({properties,targets,state=null,histories={},now=Date.now(),verifiedTargets=[]}){
 const buildings=properties.map(p=>validateV0('Building',select('Building',{...p,building_id:p.id??p.building_id})));
 const byBuilding=new Map(buildings.map(b=>[b.building_id,b]));
 const monitorStatus=Object.values(targets).filter(t=>t.active&&t.monitoringSupported).map(t=>{
  const r=state?.sites?.[t.id],threshold=Math.max(180000,(state?.settings?.interval||60)*2500),plans=Object.values(r?.plans||{});
  const failed=r?.paused||r?.failures||r?.historyError||r?.errorType||r?.diagnostics?.error||r?.diagnostics&&['monitor_network_error','monitor_parse_error'].includes(r.diagnostics.status);
  const stale=r?.lastGood<r?.sessionStart||!fresh(r?.lastGood,now,threshold)||!fresh(r?.lastChecked,now,threshold)||!plans.length||plans.some(p=>!fresh(p.checkedAt,now,threshold));
  const unknown=plans.some(p=>!['available','unavailable'].includes(p.status));
  const offline=!state?.enabled||(Array.isArray(state.settings?.targetIds)&&!state.settings.targetIds.includes(t.id));
  const error=!offline&&(failed||!r?.tabId||stale);
  const proven=verifiedTargets.includes(t.id)&&t.status!=='experimental'&&!unknown&&['monitor_ok_available','monitor_ok_no_availability'].includes(r?.diagnostics?.status);
  const status=offline?'OFFLINE':error?'ERROR':proven?'VERIFIED':'EXPERIMENTAL';
  const reason=offline?'Monitoring inactive or unavailable':error?(r?.historyError||r?.diagnostics?.error||r?.status||'Missing, failed or stale observation'):!proven?'Live behavior is not fully qualified, or observation is partial':null;
  return validateV0('MonitorStatus',select('MonitorStatus',{monitor_id:t.id,building_id:t.building_id,provider:t.provider,status,last_checked:iso(r?.lastChecked||null),last_success:iso(r?.lastGood||null),evaluated_at:iso(now),freshness_threshold_ms:threshold,reason,source_url:t.applicationUrl}));
 });
 const monitors=new Map(monitorStatus.map(m=>[m.monitor_id,m]));
 const roomMap=new Map(),listings=[],history=[],lookup=new Map();
 for(const [targetId,h] of Object.entries(histories)){
  const target=targets[targetId];
  if(!target||h.schema_version!==1||h.provider!==targetId||!h.listings||!Array.isArray(h.events))throw Error('Unsupported V0 history partition: '+targetId);
  for(const record of Object.values(h.listings)){
   const l=record.listing;if(!l||typeof l.listing_id!=='string'||(l.monitor_id||l.provider)!==targetId)throw Error('Invalid V0 listing partition: '+targetId);
   const building=propertyFor({...l,provider:target.provider},properties);
   if(!building||!byBuilding.has(building.id))throw Error('Unresolved V0 building for '+l.listing_id);
   const native=l.room_type_id??(l.entity_type==='floorplan'&&targetId!=='student-experience'?l.source_id:null);
   const typeName=l.room_type_name||l.room_type;
   const roomId=canonicalRoomId(l,targetId,building.id);
   if(roomId){
    const room=validateV0('RoomType',select('RoomType',{room_type_id:roomId,building_id:building.id,provider:target.provider,source_id:native==null?null:String(native),identity_basis:native==null?'normalized_room_type_name':'provider_room_type_id',name:typeName}));
    const rank=`${l.observed_at}|${l.listing_id}`,previous=roomMap.get(roomId);
    if(!previous||rank>previous.rank)roomMap.set(roomId,{rank,room});
   }
   const m=monitors.get(targetId),eligible=!!m&&m.status==='VERIFIED'&&!record.uncertain_since&&!record.source_missing_since&&fresh(l.observed_at,now,m.freshness_threshold_ms);
   const rentBasis=l.rent_basis==='advertised_starting_price'?l.rent_basis:l.entity_type==='unit'?'observed_unit':'advertised_floorplan';
   const row=select('Listing',{...l,monitor_id:targetId,provider:target.provider,building_id:building.id,room_type_id:roomId,unit_id:l.entity_type==='floorplan'?null:l.unit_id,academic_term_id:l.academic_term_id??null,rent_basis:rentBasis,observation_fresh:eligible,current_available:eligible&&l.availability_status==='available'});
   row.source_values=sourceValues(l);row.projection_issues=issues(l);
   if(rentBasis!==l.rent_basis)row.projection_issues.push('rent_basis normalized to observed granularity; original retained');
   if(native==null&&roomId)row.projection_issues.push('Name fallback identity is lower-confidence and migration-sensitive');
   validateV0('Listing',row);if(m)validateCurrentAvailabilityV0(row,m);
   if(lookup.has(row.listing_id))throw Error('Duplicate listing identity across partitions');
   listings.push(row);lookup.set(row.listing_id,row);
  }
  const ids=new Set();
  for(const e of h.events){
   if(ids.has(e.event_id))throw Error('Duplicate history event in source stream');ids.add(e.event_id);
   const related=lookup.get(e.listing_id);
   if(related&&related.monitor_id!==targetId)throw Error('History listing crosses target partitions');
   const row=select('HistoryEvent',{...e,monitor_id:targetId,provider:target.provider,building_id:related?.building_id??null,room_type_id:related?.room_type_id??null,source_url:e.source_url??null});
   // Preserve historical payloads verbatim: do not regenerate events or claim a
   // current listing URL is the historical source. Catalog limitations remain.
   row.source_values={provider:e.provider,before:structuredClone(e.before),after:structuredClone(e.after)};
   validateV0('HistoryEvent',row);history.push(row);
  }
 }
 return {contractVersion:CONTRACT_VERSION,buildings,monitorStatus,roomTypes:[...roomMap.values()].map(v=>v.room).sort((a,b)=>a.room_type_id.localeCompare(b.room_type_id)),listings,history};
}
