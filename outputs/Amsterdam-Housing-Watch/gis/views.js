import {t,time,localizedData} from '../i18n/index.js';
import {propertyFacts,generalSource} from './facts.js';
import {providerInfo} from './registry.js';
export const element=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined&&text!==null)node.textContent=String(text);if(className)node.className=className;return node;};
export const formatTime=value=>time(value);
export const formatRent=l=>l.rent_raw || (Number.isFinite(l.rent)?`€ ${l.rent}`:t('ui.115'));
const numeric=(v,unit)=>Number.isFinite(v)?`${v.toFixed(2)} ${unit}`:t('ui.115');
export function durationLabel(episode) {
  if(!episode)return t('ui.129');
  if(!episode.closed_at)return t('ui.109');
  const span=Number(episode.observed_duration_ms);
  return t('duration',{minutes:Number.isFinite(span)?(span/60000).toFixed(1):t('unknown')})+(episode.has_observation_gap?' · '+t('gap'):'')+(episode.start_is_left_censored?' · '+t('unknownStart'):'');
}
export function safeListingLink(url) {
  try{const parsed=new URL(url);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.href:null;}catch{return null;}
}
export function listingDetails(p,{compact=false}={}) {
  const box=element('div');
  box.append(element('span',p.current_available?t('ui.116'):p.observation_fresh?t('ui.117'):t('ui.118'),'record-state'),element('h3',p.room_type),element('p',p.building));
  const fields=[['Provider',providerInfo(p.provider).name],[t('ui.119'),p.address || t('ui.115')],[t('ui.120'),formatRent(p)],[t('ui.121'),numeric(p.surface_area,'m²')],[t('ui.122'),numeric(p.price_per_m2,'€/m²')],[t('ui.123'),p.available_date || t('ui.115')],[t('firstSeen'),formatTime(p.first_seen)],[t('lastSeen'),formatTime(p.last_seen)],[t('ui.124'),durationLabel(p.latest_episode)],[t('ui.125'),p.availability_status],[t('ui.126'),t('periods',{count:p.observed_appearances})],[t('ui.127'),Number.isFinite(p.distance_to_centrum_m)?(p.distance_to_centrum_m/1000).toFixed(2)+' km':t('ui.115')],['Latitude',p.latitude],['Longitude',p.longitude]];
  const dl=element('dl');for(const [key,value] of fields){dl.append(element('dt',key),element('dd',value));}box.append(dl);
  box.append(element('p',t('locationNote'),'field-note'));
  if(!compact){
    box.append(element('p',t('coordinateSource')+': '+(p.coordinate_source || t('ui.115'))+' · '+formatTime(p.geocoded_at),'field-note'));
    for(const event of p.recent_events || [])if(event.type==='PRICE_CHANGED')box.append(element('p',formatTime(event.observed_at)+' · '+t('priceChange',{before:JSON.stringify(event.before),after:JSON.stringify(event.after)}),'field-note'));
  }
  const href=safeListingLink(p.original_listing_url);
  if(href){const link=element('a',t('ui.128'),'source-link');link.href=href;link.target='_blank';link.rel='noopener noreferrer';box.append(link);}
  return box;
}
export function propertyDetails(p) {
 const box=element('div'),facts=propertyFacts(p);
 box.append(element('h3',p.name),element('p',p.address || t('unknown')));
 function section(title,keys){box.append(element('h4',t(title)));const dl=element('dl');
 for(const key of keys){const f=facts.fields[key];if(title==='secondary'&&f.value===null)continue;let value=f.value;
 if(key==='availability'&&value)value=t(value);if(typeof value==='boolean')value=t(value?'yes':'no');
 dl.append(element('dt',t(key)),element('dd',(value===null?t('unknown'):String(localizedData(value)))+' · '+t(f.status)));}box.append(dl);}
 section('facts',['availability','rent','roomType','area','eligibility']);
 section('secondary',['availableFrom','contract','deposit','furnished','utilities','registration','age','income','student','allocation','roomCount']);
 if(p.service_cost_note)box.append(element('p',p.service_cost_note,'important'));
 if(p.allocation_note)box.append(element('p',p.allocation_note,'important'));
 const catalogue=p.room_types?.length?p.room_types:(p.detected_room_types || []);
 if(catalogue.length){box.append(element('h4',t('roomType')));
 for(const room of catalogue){
 const live=(p.detected_room_types || []).find(l=>String(l.id)===String(room.provider_room_type_id)&&room.provider_room_type_id!=null)||(!p.room_types?.length?room:null);
 const row=element('div','', 'field-note');row.append(element('strong',room.name));
 const size=room.size_m2!=null?room.size_m2:room.size_min_m2!=null?`${room.size_min_m2}–${room.size_max_m2}`:t('unknown');
 const rent=room.rent_min!=null?(room.rent_max!=null?`€ ${room.rent_min}–${room.rent_max}`:`≥ € ${room.rent_min}`):room.rent_raw || t('unknown');
 row.append(element('p',`${t('area')}: ${size} m² · ${t('rent')}: ${rent}`));
 row.append(element('p',`${t('furnished')}: ${room.furnished==null?t('unknown'):t(room.furnished?'yes':'no')} · ${t('availability')}: ${t(live?.status || 'unknown')} · ${t('lastCheck')}: ${formatTime(live?.last_seen)}`));
 const dl=element('dl');for(const [label,value] of [[t('capacity'),room.capacity],[t('privateBathroom'),room.private_bathroom],[t('privateKitchen'),room.private_kitchen]])dl.append(element('dt',label),element('dd',value==null?t('unknown'):typeof value==='boolean'?t(value?'yes':'no'):value));row.append(dl);box.append(row);
 }}
 for(const [key,label] of [['applicationUrl','apply'],['propertySourceUrl','propertySource'],['availabilitySourceUrl','availabilitySource'],['rentSourceUrl','rentSource'],['eligibilitySourceUrl','eligibilitySource']]){
 const href=safeListingLink(facts.sources[key]);if(!href)continue;
 const a=element('a',t(generalSource(href)?'generalSource':label),'source-link');a.href=href;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}
 const details=element('details');details.append(element('summary',t('system')));
 const dl=element('dl');for(const [label,value] of [[t('providers'),providerInfo(p.provider).name],[t('monitor'),t(p.monitor_status || 'stopped')],[t('lastCheck'),formatTime(p.last_attempted)],[t('lastSuccess'),formatTime(p.last_checked)],[t('completeness'),`${facts.known} / ${facts.verified} / ${facts.total}`]])dl.append(element('dt',label),element('dd',value));details.append(dl);if(p.diagnostics){const debug=element('pre',JSON.stringify({...p.diagnostics,last_meaningful_change:p.last_meaningful_change},null,2));debug.style.whiteSpace='pre-wrap';details.append(debug);}box.append(details);
 return box;
}
