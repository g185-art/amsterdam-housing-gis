import {TARGETS,officialLink} from '../providers/registry.js';
export const FACT_STATES=['VERIFIED','UNVERIFIED','INFERRED','UNKNOWN','STALE'];
export function fact(value,{state=null,source=null,verifiedAt=null,now=Date.now(),maxAgeDays=90}={}){
 const present=value!==null&&value!==undefined&&value!=='';
 const dated=verifiedAt&&Number.isFinite(Date.parse(verifiedAt));
 let status=!present?'UNKNOWN':FACT_STATES.includes(state)&&state!=='UNKNOWN'?state:'UNVERIFIED';
 if(present&&status==='VERIFIED'&&(!source||!dated))status='UNVERIFIED';
 if(present&&dated&&now-Date.parse(verifiedAt)>maxAgeDays*86400000)status='STALE';
 return {value:present?value:null,status,source,verifiedAt};
}
export function propertyFacts(p,now=Date.now()){
 const target=Object.values(TARGETS).find(t=>t.building_id===p.id);
 const sources={propertySourceUrl:p.propertySourceUrl||p.official_url||p.source_url||null,
 availabilitySourceUrl:p.availabilitySourceUrl||target?.applicationUrl||null,
 rentSourceUrl:p.rentSourceUrl||p.rent_source||null,eligibilitySourceUrl:p.eligibilitySourceUrl||p.eligibility_source||null,
 applicationUrl:target?officialLink(p.applicationUrl||p.booking_url,target.id)||target.applicationUrl:null};
 const build=(key,value,source,date)=>fact(value,{state:p.field_status?.[key] || (source&&date?'VERIFIED':null),source,verifiedAt:date,now});
 const fields={
 availability:build('availability',p.availability_status==='unknown'?null:p.availability_status,sources.availabilitySourceUrl,p.last_checked),
 rent:build('rent',p.rent_min!=null?(p.rent_max!=null?`€ ${p.rent_min} – ${p.rent_max}`:`≥ € ${p.rent_min}`):null,sources.rentSourceUrl,p.rent_verified_at),
 roomType:build('room_type',p.room_types?.length?p.room_types.map(r=>r.name).join(' / '):p.room_type,p.room_types?.length?p.housing_source_url:null,p.room_types?.length?p.source_checked_at:null),area:build('surface_area',p.surface_area,null,null),
 address:build('address',p.address,p.address_source,p.source_checked_at),eligibility:build('eligibility',p.eligibility_summary || p.eligibility,sources.eligibilitySourceUrl,p.source_checked_at)
 };
 // A stale/failed monitor can never make an old availability sample current.
 if(fields.availability.value&&p.monitor_status!=='healthy'&&p.monitor_status!=='partial')fields.availability.status='STALE';
 for(const [key,field] of Object.entries({availableFrom:'available_from',contract:'contract_length',deposit:'deposit',furnished:'furnished',utilities:'utilities',registration:'registration',age:'age_restriction',income:'income_restriction',student:'student_only',allocation:'allocation_mode',roomCount:'availability_count'}))fields[key]=build(field,p[field],p.field_sources?.[field]?.url,p.field_sources?.[field]?.verified_at);
 return {fields,sources,known:Object.values(fields).filter(f=>f.value!==null).length,verified:Object.values(fields).filter(f=>f.status==='VERIFIED').length,total:Object.keys(fields).length};
}
export function generalSource(url){try{return new URL(url).pathname.replaceAll('/','')==='';}catch{return false;}}
