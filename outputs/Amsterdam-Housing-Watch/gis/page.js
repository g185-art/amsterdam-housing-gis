import {initI18n,t,time} from '../i18n/index.js';
import {createGISClient} from './client.js';
import {createHousingMap} from './map.js';
import {CENTRUM} from './properties.js';
import {PRIMARY_PROVIDERS as PROVIDERS,filterBuildings} from './registry.js';
import {insideRadius} from './spatial.js';
import {filterFeatures,featureCollection} from './data.js';
import {buildingSummary,element,listingDetails,propertyDetails,formatTime,formatRent} from './views.js';
initI18n();
const $=id=>document.getElementById(id),client=createGISClient();
let data=null,visible=[],selection=null,requestId=0;
const healthLabels=()=>({partial:t('ui.54'),healthy:t('ui.55'),stopped:t('ui.56'),stale:t('ui.57'),attention:t('ui.58')});
function showError(e){$('error').hidden=false;$('error').textContent=String(e.message || e);}
function choose(item,{scroll=true}={}){selection=item;$('selection').replaceChildren(item.kind==='listing'?listingDetails(item.listing):propertyDetails(item.property,monthlyLimit()));if(scroll)document.querySelector('.inspector').scrollTop=0;}
const map=createHousingMap(choose);
for(const p of PROVIDERS){
 const label=element('label',null,'check provider-label'),input=element('input');input.type='checkbox';input.checked=true;input.value=p.id;input.className='provider-input';
 const dot=element('i',null,'provider-color');dot.style.background=p.color;
 label.append(input,dot,element('span',p.name));const status=element('p',t('ui.53'),'provider-health');status.id='health-'+p.id;$('provider-filters').append(label,status);
 const legend=element('span'),icon=element('i',null,'legend-dot');icon.style.background=p.color;legend.append(icon,element('span',p.name));$('provider-legend').append(legend);
}
function monthlyLimit(){
 const input=$('monthly-budget');
 return input.value!=='' && input.validity.valid ? input.valueAsNumber : null;
}
function settings(){
 const limit=monthlyLimit();
 $('budget-only').disabled=limit===null;
 const budgetCap=$('budget-only').checked ? limit : null;
 const raw=$('max-rent').value.trim(),maxRent=raw===''?null:Number(raw);
 if(maxRent!==null&&(!Number.isFinite(maxRent)||maxRent<0))throw Error(t('ui.59'));
 return {budgetCap,providers:Array.from(document.querySelectorAll('.provider-input:checked')).map(e=>e.value),radiusKm:Number($('radius').value),currentOnly:$('current-only').checked,maxRent,
   studentOnly:$('student-only').checked,mixedOnly:$('mixed-only').checked,monitorOnly:$('monitor-only').checked,showRings:$('show-rings').checked,showProperties:$('show-properties').checked,showListings:$('show-listings').checked,showBasemap:$('show-basemap').checked};
}
function render(){
 if(!data)return;
 if($('coverage'))$('coverage').textContent=t('targets')+': '+data.properties.filter(p=>p.monitor_supported).length;
 const options=settings();
 const buildings=filterBuildings(data.properties,{...options,radiusKm:null}).filter(p=>!p.geocode||insideRadius(p.geocode,CENTRUM,options.radiusKm));
 const allowed=new Set(filterBuildings(data.properties,{...options,maxRent:null,radiusKm:null}).map(p=>p.id));
 visible=filterFeatures(data,options).filter(f=>allowed.has(f.properties.building_id));map.draw(data,visible,options);
 const all=filterFeatures(data,{...options,currentOnly:false}).filter(f=>allowed.has(f.properties.building_id)),current=all.filter(f=>f.properties.current_available);
 const rents=current.map(f=>f.properties.rent).filter(Number.isFinite).sort((a,b)=>a-b),mid=Math.floor(rents.length/2);
 const median=rents.length?(rents.length%2?rents[mid]:(rents[mid-1]+rents[mid])/2):null;
 $('available-count').textContent=data.source_mode==='extension'&&(current.length || all.length&&all.every(f=>f.properties.observation_fresh&&f.properties.availability_status==='unavailable'))?current.length:'—';$('mapped-count').textContent=all.length;
 $('property-count').textContent=buildings.filter(p=>p.geocode).length;
 $('median-rent').textContent=median===null?'—':'€'+Math.round(median);$('median-rent').title=t('ui.60');
 $('map-count').textContent=`${buildings.filter(p=>p.geocode).length} ${t('buildings')} · ${visible.length} ${t('roomType')} · ${options.radiusKm} km`;$('result-count').textContent=visible.length;
 $('mode-banner').textContent=data.source_mode==='extension'?t('ui.61'):data.source_mode==='import'?t('ui.62'):data.source_mode==='extension-unavailable'?t('ui.63'):t('ui.64');
 $('map-empty').textContent=!options.showListings?t('ui.65'):visible.length?'':data.features.length||data.unlocated.length?t('ui.66'):t('ui.67');
 for(const p of PROVIDERS){const targets=data.properties.filter(b=>b.provider===p.id&&b.monitor_supported);$('health-'+p.id).textContent=targets.length?targets.map(b=>b.name.replace(/^OurDomain Amsterdam |^Student Experience Amsterdam |^Xior /,'')+': '+(data.source_mode==='extension'?(healthLabels()[b.monitor_status] || t('ui.107')):t('availabilityUnavailable'))).join(' · '):t('ui.68');}
 $('building-result-count').textContent=buildings.length;
 $('building-results').replaceChildren(...buildings.map(p=>{const b=element('button',p.name,'building-row');b.dataset.buildingId=p.id;b.append(buildingSummary(p,monthlyLimit()));b.append(element('span',(p.geocode?t('ui.69'):t('ui.70'))+' · '+(p.monitor_supported?t('ui.71'):t('ui.53'))));b.onclick=()=>{choose({kind:'property',property:p});if(p.geocode){$('show-properties').checked=true;map.selectBuilding(p.id);}};return b;}));
 if(!buildings.length)$('building-results').append(element('p',t('ui.72'),'field-note'));
 $('listing-results').replaceChildren(...visible.map(f=>{const p=f.properties,b=element('button',p.room_type,'listing-row');b.append(element('span',`${formatRent(p)} · ${(p.distance_to_centrum_m/1000).toFixed(2)} km · ${p.current_available?t('available'):t('ui.43')}`));b.onclick=()=>{$('show-listings').checked=true;map.select(f.id);};return b;}));
 if(!visible.length)$('listing-results').append(element('p',t('ui.73'),'field-note'));
 const q=[[t('ui.74'),data.features.length],[t('ui.75'),data.unlocated.length],[t('ui.76'),data.properties.filter(p=>p.geocode?.status==='ok').length+' / '+data.properties.length],[t('ui.77'),t('ui.78')]];
 $('quality').replaceChildren(...q.map(([k,v])=>{const e=element('div',null,'quality-row');e.append(element('span',k),element('span',v));return e;}));
 $('updated').textContent=`${t('lastCheck')}: ${formatTime(data.generated_at)} · Europe/Amsterdam`;
 if(selection?.kind==='property'){
   const updated=buildings.find(p=>p.id===selection.property.id);
   if(updated)choose({kind:'property',property:updated},{scroll:false});else{selection=null;$('selection').replaceChildren(element('p',t('ui.79')));}
 }
 if(selection?.kind==='listing'){
   const updated=visible.find(f=>f.id===selection.listing.listing_id);
   if(updated)choose({kind:'listing',listing:updated.properties},{scroll:false});else {selection=null;$('selection').replaceChildren(element('p',t('ui.80')));}
 }
 const messages=Object.values(data.errors || {});
 for(const p of data.properties)if(p.geocode?.status==='error')messages.push(p.building+'：'+p.geocode.error+' · '+t('retry'));
 if(messages.length)showError(messages.join('\n'));
}
async function refresh(){const id=++requestId;const result=await client.read();if(id!==requestId)return;data=result;$('error').hidden=true;render();}
async function locate(){
 $('locate').disabled=true;
 try{const results=await client.locate();await refresh();const errors=results.filter(r=>r.status==='error');if(errors.length)showError(errors.map(r=>r.error).join('\n'));}
 catch(e){showError(e);}finally{$('locate').disabled=false;}
}
for(const input of document.querySelectorAll('.filters input:not([type=file]),.filters select'))input.addEventListener('change',()=>{try{render();}catch(e){showError(e);}});
for(const id of ['monthly-budget','max-rent'])$(id).addEventListener('input',()=>{try{render();}catch(e){showError(e);}});
$('all-providers').onclick=()=>{for(const input of document.querySelectorAll('.provider-input'))input.checked=true;try{render();}catch(e){showError(e);}};
$('refresh').onclick=()=>refresh().catch(showError);$('locate').onclick=locate;$('fit').onclick=()=>map.home();
$('import').onchange=async()=>{
 try{for(const file of $('import').files){if(file.size>3_000_000)throw Error(t('ui.81'));client.importHistory(JSON.parse(await file.text()));}$('current-only').checked=false;await locate();}
 catch(e){showError(e);}finally{$('import').value='';}
};
$('clear-import').onclick=()=>{client.clearImport();$('current-only').checked=true;refresh().catch(showError);};
$('export-geojson').onclick=()=>{
 const blob=new Blob([JSON.stringify(featureCollection(visible),null,2)],{type:'application/geo+json'});
 const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download='amsterdam-housing-observations.geojson';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
globalThis.addEventListener('languagechange',render);
await refresh().catch(showError);
const timer=setInterval(()=>refresh().catch(showError),15000);
addEventListener('beforeunload',()=>{clearInterval(timer);map.destroy();});
