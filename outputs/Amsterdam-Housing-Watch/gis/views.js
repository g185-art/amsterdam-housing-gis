import {monthlyCost,buildingCost,priceTrust,compareCost} from './budget.js';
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
function costSummary(cost,limit) {
 const money=n=>'€'+(n/100).toFixed(2).replace(/\.00$/,'');
 const result=compareCost(cost,limit);
 const amounts=cost ? money(cost.low)+(cost.high!==null && cost.high!==cost.low?'–'+money(cost.high):'') : '';
 const label=cost ? t('budget.'+cost.kind)+' · '+amounts : '';
 return element('span',[label,result && t('budget.'+result)].filter(Boolean).join(' · '),'cost-line '+(result||''));
}
export function buildingSummary(p,limit) {
 return costSummary(buildingCost(p),limit);
}
export function propertyDetails(p,limit=null) {
 const box=element('div'),facts=propertyFacts(p);
 box.append(element('h3',p.name),element('p',p.address || t('unknown')));
 function section(title,keys){box.append(element('h4',t(title)));const dl=element('dl');
 for(const key of keys){const f=facts.fields[key];if(title==='secondary'&&f.value===null)continue;let value=f.value;
 if(key==='availability'&&value)value=t(value);if(typeof value==='boolean')value=t(value?'yes':'no');
 dl.append(element('dt',t(key)),element('dd',(value===null?t('unknown'):String(localizedData(value)))+' · '+t(f.status)));}box.append(dl);}
 if(p.room_types?.[0]?.price_status!=='dated_tariff' || limit!=null)box.append(buildingSummary(p,limit));
 section('facts',['availability','rent','roomType','area','eligibility']);
 section('secondary',['availableFrom','contract','deposit','furnished','utilities','registration','age','income','student','allocation','roomCount']);
 if(Number.isFinite(p.service_cost_min)){
   const range=p.service_cost_max>p.service_cost_min?'–'+p.service_cost_max:'';
   const fee=p.id==='xior-karspeldreef'?t('feeConflict'):p.id==='se-ndsm'?t('ndsmExtras'):'€ '+p.service_cost_min+range;
   box.append(element('p',t('extraMonthly')+': '+fee,'important'));
 }
 const tariff=p.room_types?.[0]?.price_status;
 if(tariff==='dated_tariff' && Number.isFinite(p.rent_min) && Number.isFinite(p.service_cost_min)){
   box.append(element('p',t('costFrom',{sum:p.rent_min+p.service_cost_min}),'important'),element('p',t('advanceDetails')));
   if(p.closing_date)box.append(element('p',t('closesOn',{date:p.closing_date}),'important'));
 }
 if(!tariff && p.service_cost_note && p.id!=='se-ndsm')box.append(element('p',p.service_cost_note,'important'));
 if(p.allocation_note)box.append(element('p',p.allocation_note,'important'));
 const catalogue=p.room_types?.length?p.room_types:(p.detected_room_types || []);
 if(!catalogue.length && p.id==='social-city')box.append(element('p',t('noStudentTypes')));
 if(catalogue.length){box.append(element('h4',t('roomType')));
 for(const room of catalogue){
 const live=(p.detected_room_types || []).find(l=>String(l.id)===String(room.provider_room_type_id)&&room.provider_room_type_id!=null)||(!p.room_types?.length?room:null);
 const row=element('div','', 'field-note');row.append(element('strong',room.name));
 const size=room.size_m2!=null?room.size_m2:room.size_min_m2!=null?`${room.size_min_m2}–${room.size_max_m2}`:t('unknown');
 const rent=room.rent_min!=null?(room.rent_max!=null?`€ ${room.rent_min}–${room.rent_max}`:`≥ € ${room.rent_min}`):room.rent_raw || t('unknown');
 const basis=room.rent_basis;
 const reason=({dated_tariff:'oldRate',enquiry:'enquiry',unit_quote:'unitQuote',stay_quote:'stayQuote'})[room.price_status] || 'missingRate';
 const amount=room.rent_min==null && p.room_types?.length?t(reason):rent;
 const label=room.rent_min==null?'':basis==='advertised_inclusive_starting_price'?t('priceInclusive'):basis==='advertised_rent_excl_service_costs'?t('priceExclusive'):'';
 row.append(element('p',t('area')+': '+size+(room.size_m2!=null||room.size_min_m2!=null?' m²':'')+' · '+t('rent')+': '+amount+(label?' · '+label:'')));
 if(p.room_types?.length){
   const trust=priceTrust(p,room);
   const date=room.price_checked_at || room.rent_verified_at || room.source_checked_at;
   row.append(element('span',t('trust.'+trust)+(date?' · '+date:''),'price-badge '+trust));
   row.append(costSummary(monthlyCost(p,room),limit));
   const ref=room.reference_rent;
   if(room.rent_min==null && ref && ref.basis==='excluding_service_costs'){
     const range=ref.min===ref.max?ref.min:ref.min+'–'+ref.max;
     row.append(element('p',t('pastRate',{date:ref.effective_from})+' · €'+range,'field-note'));
   }

   if(room.contract_duration)row.append(element('p',t('contract')+': '+room.contract_duration));
   const allowance=t(room.allowance_claim==null?'allowUnknown':room.allowance_claim?'allowMaybe':'allowNo');
   row.append(element('p',allowance));
   const links=new Map();
   for(const [url,key,date] of [[room.source_url,'roomSource',room.source_checked_at],[room.rent_source_url,'rentSource',room.rent_verified_at],[room.allowance_source_url,'eligibilitySource',room.allowance_verified_at],[room.capacity_source_url,'capacity',room.capacity_verified_at]]){
     const href=safeListingLink(url);
     if(!href)continue;
     const labels=links.get(href)||[];
     labels.push(t(key)+(date?' · '+date:''));
     links.set(href,labels);
   }
   for(const [href,labels] of links){
     const a=element('a',labels.join(' / '),'source-link');
     a.href=href;a.target='_blank';a.rel='noopener noreferrer';row.append(a);
   }
 }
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
