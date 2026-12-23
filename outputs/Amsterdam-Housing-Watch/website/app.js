import {propertyPhotos} from './property-photos.js';
import {createAssistant} from './assistant-view.js';
import {applicationFields,applicationInformation,applicationStatus} from './application-info.js';
import {createWebsiteClient,buildingAvailability,freshMonitor,websiteBuildings} from '../model/website-client.js';
import {t,getLanguage,setLanguage,date,price,money} from './messages.js';
import {createAtlasMap} from './map.js';
import {monthlyTotal,budgetMinimum,newRoomFilters,hasRoomFilters,matchingRooms,buildingSortValue,compareRoomValues} from './room-search.js';
const deviceSite=document.body.dataset.deviceSite==='true';
const extensionPage=location.protocol==='chrome-extension:';
const client=createWebsiteClient(),main=document.getElementById('main');
let localStatus=null,subscriptionPortal=null, monitoringEvidence=null, monitoringBusy=false;
let baseCatalog=null,catalogFactsBusy=false,catalogSync='disabled',catalogSyncAt=null,catalogCache=null;
const catalogCacheKey='ahi-public-catalog-facts-v1';
try{const raw=sessionStorage.getItem(catalogCacheKey);if(raw&&raw.length<=300000)catalogCache=JSON.parse(raw);}catch{}
let roomFilters=newRoomFilters();
let catalog=null,snapshot=null,connection='checking',catalogFailed=false,map=null,loading=false,catalogBusy=false,freshnessTimer;
let query='',provider='',eligibility='',view=location.hash==='#/map'?'map':'list',includeArchived=false,historyBuilding='',historyLimit=30;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>v===null||v===undefined||v===''?t('unknown'):String(v);
const bool=v=>v===true?t('yes'):v===false?t('no'):t('unknown');
const link=(url,label,css='source-link')=>{try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return '';return `<a class="${css}" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;}catch{return '';}};
const photosFor=id=>Object.hasOwn(propertyPhotos,id)?propertyPhotos[id]:[];
function propertyPhoto(photo,{className='',priority=false}={}){
 const image=`<img src="website/photos/${esc(photo.file)}" alt="${esc(photo.subject)}" ${priority?'fetchpriority="high"':'loading="lazy"'} decoding="async">`;
 return `<figure class="property-photo ${className}">${image}<figcaption>${esc(photo.subject)} · ${photo.year} · ${link(photo.source,photo.author)} · ${link(photo.licenseUrl,photo.license)} · ${esc(t('photoAdaptation'))}</figcaption></figure>`;
}
const routeFor=id=>'#/buildings/'+encodeURIComponent(id);
const buildings=()=>websiteBuildings(catalog,snapshot);
const profile=id=>catalog?.profiles[id]||{};
const mapRow=b=>({...b,locationPrecision:profile(b.building_id).location_precision});
const providerName=id=>catalog?.providers.find(p=>p.id===id)?.name||id;
const buildingName=id=>buildings().find(b=>b.building_id===id)?.name||t('unresolved');
const fact=(label,content)=>`<div class="fact"><dt>${esc(t(label))}</dt><dd>${esc(value(content))}</dd></div>`;
function route(){const parts=location.hash.slice(1).split('/').filter(Boolean);let id=null;try{id=decodeURIComponent(parts[1]||'');}catch{}return {page:parts[0]||'listings',id};}
function badge(status){return `<span class="badge ${esc(status?.toLowerCase()||'neutral')}">${esc(t(status||'noMonitor'))}</span>`;}
const legacyPage=location.origin==='http://127.0.0.1:8765'&&location.pathname==='/'&&!document.body.dataset.publicSite;
let samples=[];
function samplePanel(id){
 if(!legacyPage)return '';
 if(!samples.length)return snapshot&&!loading?'<p class="notice">'+esc(t('archiveOnly'))+'</p>':'';
 const panels=samples.map(row=>{
  const m=snapshot?.monitorStatus.find(m=>m.monitor_id===row.id);
  if(!m||id&&id!==m.building_id)return '';
  const b=buildings().find(b=>b.building_id===m.building_id);
  if(!b)return '';
  const items=row.until>Date.now()?row.items:[];
  const units=items.filter(x=>x.unit).length;
  const status=items.length||!row.items.length?row.status:'watchWaiting';
  return '<details data-state="source-'+esc(row.id)+'"><summary>'+esc(b.name)+' · '+esc(t(status))+'</summary>'+
   '<p>'+(items.length?esc(t('sampleCounts',{types:items.length-units,units}))+' · ':'')+esc(row.checked?date(new Date(row.checked).toISOString()):t('unknown'))+'</p>'+
   items.map(x=>'<p>'+esc([x.name,x.term&&t('sampleTerm')+' '+x.term,x.rent,x.review&&t('watchReview')].filter(Boolean).join(' · '))+'</p>').join('')+
   link(b.application_url,t('source'))+'</details>';
 }).join('');
 if(!panels)return '';
 return '<section class="local-access"><div><h2>'+esc(t('localSamples'))+'</h2><p>'+esc(t('sampleNote'))+'</p>'+
  (samples.some(r=>r.historyError)?'<p class="warning">'+esc(t('archiveIssue'))+'</p>':'')+panels+'</div></section>';
}
let pairing=null,pairTimer,phaseTimer;
let downloaded=false,returnAfter=0;
try{downloaded=sessionStorage.getItem('ahi-download')==='1.5.6';}catch{}
const pairLabels=new Set(['watchChecking','watchPaused','watchWaiting','watchChecked','watchFailed','watchPartial','noticeReview','noticeClosed','pageWatch','watchReview','noOpeningSeen']);
const deviceRow=id=>pairing?.enabled?pairing.rows?.find(r=>r.id===id):null;
const supported=id=>profile(id).pageWatchUrl||profile(id).monitorSupported||['campus-diemen','xior-brinktoren'].includes(id);
function ageLabel(at){
 const seconds=Math.max(0,Math.floor((Date.now()-at)/1000));
 const [value,unit]=seconds<60?[seconds,'second']:seconds<3600?[Math.floor(seconds/60),'minute']:[Math.floor(seconds/3600),'hour'];
 return new Intl.RelativeTimeFormat(getLanguage()).format(-value,unit);
}
setInterval(()=>{
 if(!document.hidden)for(const span of document.querySelectorAll('[data-check-age]'))
  span.textContent=ageLabel(Number(span.dataset.checkAge));
},1000);
function checkTimes(id){
 const row=deviceRow(id);
 if(!row)return '';
 const renderTime=(label,at)=>{
  if(!Number.isSafeInteger(at)||at<=0||at>Date.now())return esc(t(label))+' · '+esc(t('unknown'));
  const stamp=new Intl.DateTimeFormat(getLanguage(),{dateStyle:'medium',timeStyle:'long',timeZone:'Europe/Amsterdam'}).format(at);
  return esc(t(label))+' · <time datetime="'+new Date(at).toISOString()+'">'+esc(stamp)+' (Amsterdam)</time> · <span data-check-age="'+at+'">'+esc(ageLabel(at))+'</span>';
 };
 return '<small class="check-times">'+renderTime('lastSuccess',row.lastSuccess)+
   (row.lastCheck&&row.lastCheck!==row.lastSuccess?'<br>'+renderTime('lastCheck',row.lastCheck):'')+'</small>';
}
function deviceHint(id){
 if(!supported(id))return t('staticOnly');
 return t(!pairing?'installMissing':!pairing.linked?'watchReady':!pairing.enabled?'watchIdle':'notSelected');
}
function localLabel(id,roomId){
 const row=deviceRow(id);
 if(!row)return '';
 let key=row.status;
 if(key==='watchChecking'&&!(row.until>Date.now()))key='watchWaiting';
 if(['watchWaiting','watchChecked','watchPartial','noticeReview','noticeClosed','pageWatch'].includes(key)&&!(row.until>Date.now()))key=row.lastSuccess?'watchExpired':'watchWaiting';
 if(key==='watchExpired')return t(key);
 if(roomId&&key==='watchChecked')key=row.rooms?.[roomId];
 if(roomId&&['watchPartial','noticeReview','noticeClosed','pageWatch'].includes(key))return '';
 return pairLabels.has(key)?t('watchLocal')+' · '+t(key):'';
}
function updatePairing(next){
 const changed=JSON.stringify(pairing)!==JSON.stringify(next);
 pairing=next;
 clearTimeout(phaseTimer);
 const now=Date.now(),expiry=next?.rows?.map(r=>r.until).filter(t=>Number.isSafeInteger(t)&&t>now&&t-now<=3600000);
 if(expiry?.length)phaseTimer=setTimeout(()=>{if(catalog)renderPreservingView();},Math.min(...expiry)-now+1);
 if(changed&&catalog)renderPreservingView();
}
if(document.body.dataset.publicSite){
 window.addEventListener('message',e=>{
  const data=e.data;
  if(e.source!==window||e.origin!==location.origin||data?.channel!=='ahi-site-status-1'||typeof data.linked!=='boolean')return;
  if(data.linked&&(!Array.isArray(data.rows)||data.rows.length>18||data.rows.some(r=>!r||!pairLabels.has(r.status))))return;
  clearTimeout(pairTimer);
  pairTimer=setTimeout(()=>updatePairing(null),16000);
  returnAfter=0;
  updatePairing(data.linked?{linked:true,enabled:data.enabled===true,rows:data.enabled===true?data.rows:[]}:{linked:false});
 });
}
function availability(b){
 const sample=legacyPage&&samples.find(r=>snapshot?.monitorStatus.some(m=>m.monitor_id===r.id&&m.building_id===b.building_id));
 const local=sample?t(sample.items.length&&sample.until<=Date.now()?'watchWaiting':sample.status):localLabel(b.building_id);
 if(deviceSite)return local||deviceHint(b.building_id);
 if(!local&&b.building_id==='se-minervahaven'&&activeLead()&&!snapshot)return t('leadCheck');
 const a=buildingAvailability(snapshot,b.building_id);if(local)return a.kind==='available'?t('available',{count:a.listings.length})+' · '+local:local;return a.kind==='available'?t('available',{count:a.listings.length}):a.kind==='noConfirmed'?t('noConfirmed'):t('availabilityUnknown');}
function navigation(){
 document.documentElement.lang=getLanguage();
 document.getElementById('navigation').setAttribute('aria-label',t('mainNavigation'));
 document.getElementById('product-navigation').setAttribute('aria-label',t('productNavigation'));
 document.querySelector('.skip-link').textContent=t('skip');
 document.getElementById('language').value=getLanguage();document.getElementById('language-label').textContent=t('language');
 const page=route().page,publicSite=Boolean(document.body.dataset.publicSite);
 const tabs=[['listings',deviceSite?'directoryNav':'liveListings','#/'],['map','map','#/map'],['history','history','#/history'],['monitoring','monitoring','#/monitoring'],['atlas','buildingsNav','#/atlas'],['alerts','navAlerts','#/alerts']];
 if(!publicSite)tabs.push(['application','assistantTitle','#/application']);
 document.getElementById('navigation').innerHTML=tabs.map(([key,label,url])=>`<a href="${url}" ${page===key||page==='buildings'&&key==='atlas'?'aria-current="page"':''}>${esc(t(label))}</a>`).join('');
 document.getElementById('product-navigation').innerHTML=[["navHousing", extensionPage?"index.html":"./"], ["navMonitor", "dashboard.html"], ["navGis", "gis.html"], ["navHistory", "#/history"], ["navValidation", "validation.html"], ["navAlerts", "dashboard.html#alerts"]].filter(([key])=>!document.body.dataset.publicSite||key==='navHousing').map(([key,url])=>`<a href="${url}">${esc(t(key))}</a>`).join('');
 document.getElementById('product-navigation').hidden=publicSite;
 document.getElementById('footer').textContent=t('footer');
 const status=document.getElementById('connection');
 let label=connection;
 if(connection==='disconnected'&&document.body.dataset.publicSite)label=document.body.dataset.preview?(activeLead()?'previewSignal':'previewLeadOnly'):'sharedError';
 if(extensionPage&&connection==='disconnected')label='localError';
 if(connection==='connected'){
  const rows=snapshot.monitorStatus;
  if(extensionPage&&rows.length&&rows.every(m=>m.status==='OFFLINE'))label=localStatus?.enabled?'localReading':'localStopped';
  else if(!rows.some(m=>m.status==='VERIFIED'&&freshMonitor(m)))label='noVerifiedMonitoring';
  else if(extensionPage)label='localReading';
 }
 if(legacyPage&&connection==='connected'&&!samples.length)label='archiveOnly';
 if(deviceSite)label=!pairing?'catalogReady':!pairing.linked?'watchReady':pairing.enabled?'watchEnabled':'watchIdle';
 if(!catalog)label=catalogFailed?'catalogError':'catalogLoading';
 status.className='connection '+(deviceSite&&catalog?(pairing?.linked?'connected':'checking'):connection);
 status.innerHTML=`<span class="connection-dot" aria-hidden="true"></span><span>${esc(t(label))}</span><button type="button" id="retry" ${loading||catalogBusy?'disabled':''}>${esc(t('retry'))}</button>`;
 document.getElementById('retry').onclick=()=>{if(catalogFailed)return loadCatalog().then(refreshCatalogFacts);if(deviceSite)return location.reload();void refreshCatalogFacts();return refreshLive();};
}
function followBuilding(id){
 if(!profile(id).monitorSupported||!subscriptionPortal)return '';
 return link(subscriptionPortal+'#building='+encodeURIComponent(id),t('openSubscriptionPortal'),'button follow-building');
}
function roomFiltersHTML(scope){
 const id=key=>scope+'-room-'+key;
 const option=(key,value,label)=>`<option value="${value}" ${roomFilters[key]===value?'selected':''}>${esc(t(label))}</option>`;
 const number=(key,label,min)=>`<label>${esc(t(label))}<input id="${id(key)}" type="number" min="${min}" step="${key==='adults'?1:'any'}" value="${esc(roomFilters[key])}" inputmode="${key==='adults'?'numeric':'decimal'}"></label>`;
 const select=(key,label,options)=>`<label>${esc(t(label))}<select id="${id(key)}">${options.map(([v,l])=>option(key,v,l)).join('')}</select></label>`;
 return `<details class="room-filter-panel" data-state="room-filters-${scope}" ${hasRoomFilters(roomFilters)||roomFilters.sort?'open':''}>
 <summary>${esc(t('roomFilterTitle'))}</summary><p class="small">${esc(t('roomFilterNote'))}</p>
 <div class="room-filter-grid">${number('budget','roomBudget',0)}${select('basis','roomBudgetBasis',[['total','roomBudgetTotal'],['rent','roomBudgetRent']])}${number('area','roomMinArea',0)}${number('adults','roomAdults',1)}${select('allowance','roomAllowanceFilter',[['','roomAllowanceAny'],['conditional','roomAllowanceConditional'],['excluded','roomAllowanceExcluded'],['unknown','roomAllowanceUnknown']])}${select('sort','roomSort',[['','roomSortDefault'],['budget','roomSortBudget'],['area','roomSortArea'],['adults','roomSortAdults']])}</div>
 <button type="button" id="${id('clear')}">${esc(t('roomFilterClear'))}</button></details>`;
}
function wireRoomFilters(scope,update){
 for(const key of Object.keys(roomFilters)){
  const field=document.getElementById(scope+'-room-'+key);if(!field)continue;
  field.addEventListener(field.tagName==='INPUT'?'input':'change',()=>{if(field.validity&&!field.validity.valid)return;roomFilters[key]=field.value;update();});
 }
 document.getElementById(scope+'-room-clear')?.addEventListener('click',()=>{
  roomFilters=newRoomFilters();for(const key of Object.keys(roomFilters))document.getElementById(scope+'-room-'+key).value=roomFilters[key];update();
 });
}
function matchingRoomSummary(p){
 if(!hasRoomFilters(roomFilters)&&!roomFilters.sort)return '';
 const rooms=matchingRooms(p.catalogRooms,roomFilters),costs=rooms.map(r=>budgetMinimum(r,roomFilters.basis)).filter(v=>v!==null);
 return '<div class="match-summary"><strong>'+esc(t('roomMatches',{count:rooms.length}))+'</strong>'+(costs.length?'<p class="small">'+esc(t(roomFilters.basis==='rent'?'roomBudgetRent':'roomBudgetTotal'))+': '+esc(price(Math.min(...costs),null))+'</p>':'')+'</div>';
}
function catalogSyncNotice(){
 if(catalogSync==='disabled')return '';
 const key=catalogSync==='fresh'?'catalogSyncFresh':catalogSync==='stale'?'catalogSyncStale':catalogSync==='empty'?'catalogSyncEmpty':'catalogSyncUnavailable';
 return '<p class="catalog-sync '+esc(catalogSync)+'" role="status">'+esc(t(key,{date:catalogSyncAt===null?t('unknown'):date(new Date(catalogSyncAt).toISOString())}))+'</p>';
}
function rentSummaryNote(p){const r=p.catalogRentSummary;return r?'<p class="small">'+esc(t('catalogRentSummary',{known:r.knownRooms,total:r.totalRooms,date:date(r.lastCheckedAt)}))+'</p>':'';}
function serviceSummaryNote(p){
 const r=p.catalogServiceCostSummary;
 if(!r)return p.service_cost_note?'<p class="source-text">'+esc(p.service_cost_note)+'</p>':'';
 if(r.scope==='building')return '<p class="small">'+esc(t('catalogServiceCostBuildingSummary',{date:date(r.lastCheckedAt)}))+' '+link(r.source,t('source'))+'</p>'+(r.feeConflict===true?'<p class="warning">'+esc(t('catalogServiceCostConflict'))+'</p>':'');
 return '<p class="small">'+esc(t('catalogServiceCostRoomSummary',{known:r.knownRooms,total:r.totalRooms,date:date(r.lastCheckedAt)}))+'</p>'+(p.service_cost_note?'<p class="small source-text">'+esc(p.service_cost_note)+'</p>':'');
}
function card(b){const p=profile(b.building_id),photo=photosFor(b.building_id)[0];return `<article class="building-card">
 ${photo?propertyPhoto(photo,{className:'card-photo'}):`<div class="card-media"><span>${esc(t('photoMissing'))}</span></div>`}<div class="card-content">
 <div class="card-top"><span class="provider">${esc(providerName(b.provider))}</span><span class="mini-label">${esc(t(profile(b.building_id).pageWatchUrl||b.building_id==='campus-diemen'?'pageWatch':b.building_id==='xior-brinktoren'?'manualWatch':p.monitorSupported?'supported':'staticOnly'))}</span></div>
 <h3><a href="${routeFor(b.building_id)}">${esc(b.name)}</a></h3><p class="address">${esc(value(b.address))}</p>
 <div class="card-facts"><div><span>${esc(t('staticRent'))}</span><strong>${esc(price(b.rent_min,b.rent_max))}</strong></div><div><span>${esc(t('eligibility'))}</span><strong>${esc(b.student_only===true?t('studentOnly'):b.student_only===false?t('mixed'):t('unknown'))}</strong></div></div>
 ${rentSummaryNote(p)}${matchingRoomSummary(p)}<p class="availability">${esc(availability(b))}</p>${checkTimes(b.building_id)}<a class="text-action" href="${routeFor(b.building_id)}">${esc(t('detail'))} <span aria-hidden="true">→</span></a>${followBuilding(b.building_id)}</div></article>`;}
function renderResults(){
 let filtered=buildings().filter(b=>(deviceSite||includeArchived||provider===b.provider||b.building_id==='campus-diemen'&&/canvas|ourcampus|campus diemen zuid/i.test(query)||catalog.providers.find(p=>p.id===b.provider)?.showInPrimaryUI!==false)&&(!provider||b.provider===provider)&&(!query||`${b.name} ${b.building_id==='campus-diemen'?t('formerCampus'):''} ${b.address||''} ${providerName(b.provider)}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))&&(!eligibility||eligibility==='students'&&b.student_only===true||eligibility==='mixed'&&b.student_only===false)&&(!hasRoomFilters(roomFilters)||matchingRooms(profile(b.building_id).catalogRooms,roomFilters).length>0));
 if(roomFilters.sort)filtered.sort((a,b)=>compareRoomValues(buildingSortValue(profile(a.building_id).catalogRooms,roomFilters),buildingSortValue(profile(b.building_id).catalogRooms,roomFilters)));
 document.getElementById('result-count').textContent=t('results',{count:filtered.length});
 document.getElementById('building-list').innerHTML=filtered.length?filtered.map(card).join(''):`<div class="empty-state"><h3>${esc(t('noResults'))}</h3><button type="button" id="clear-filters">${esc(t('clear'))}</button></div>`;
 const clear=document.getElementById('clear-filters');if(clear)clear.onclick=()=>{query=provider=eligibility='';includeArchived=false;roomFilters=newRoomFilters();render();};
 map?.update(filtered.map(mapRow));
 document.getElementById('atlas-layout').dataset.view=view;
 document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
}
function renderAtlas(){
 main.innerHTML=`<section class="hero"><div class="hero-copy"><p class="eyebrow">${esc(t('eyebrow'))}</p><h1>${esc(t('title'))}</h1><p class="intro">${esc(t('intro'))}</p><div class="hero-links"><a href="#/map" class="button primary">${esc(t('map'))}</a><a href="#/monitoring" class="button">${esc(t('availabilityNav'))}</a></div><p class="hero-status">${esc(deviceSite?t(pairing?.linked?(pairing.enabled?'watchEnabled':'watchIdle'):'deviceIntro'):snapshot?t('activeCoverage',{count:snapshot.monitorStatus.filter(m=>m.status==='VERIFIED'&&freshMonitor(m)).length}):t('availabilityUnknown'))}</p></div>
 ${propertyPhoto(photosFor('domain-south-east')[0],{className:'hero-photo',priority:true})}</section>
 <section class="atlas-section" aria-label="${esc(t('atlas'))}"><div class="filter-bar"><label class="search-field">${esc(t('search'))}<input id="search" type="search" value="${esc(query)}" autocomplete="off"></label>
 <label>${esc(t('provider'))}<select id="provider"><option value="">${esc(t('allProviders'))}</option>${catalog.providers.filter(p=>buildings().some(b=>b.provider===p.id)).map(p=>`<option value="${esc(p.id)}" ${provider===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
 <label>${esc(t('eligibility'))}<select id="eligibility"><option value="">${esc(t('allEligibility'))}</option><option value="students" ${eligibility==='students'?'selected':''}>${esc(t('studentOnly'))}</option><option value="mixed" ${eligibility==='mixed'?'selected':''}>${esc(t('mixed'))}</option></select></label></div>
 ${roomFiltersHTML('atlas')}<label class="archive-filter" ${deviceSite?'hidden':''}><input type="checkbox" id="include-archived" ${includeArchived?'checked':''}>${esc(t('archivedProviders'))}</label><div class="results-toolbar"><h2 id="result-count"></h2><div class="view-toggle"><button data-view="list">${esc(t('list'))}</button><button data-view="map">${esc(t('map'))}</button></div></div>
 <div id="atlas-layout" class="atlas-layout ${route().page==='map'?'atlas-map-route':''}" data-view="${view}"><div id="building-list" class="building-list"></div><section class="map-panel" aria-label="${esc(t('map'))}"><div id="atlas-map" tabindex="0" aria-label="${esc(t('map'))}"></div><p id="map-warning" class="map-warning" role="status" hidden></p><p class="map-caption">${esc(t('mapNote'))}</p></section></div></section>`;
 try{map=createAtlasMap(document.getElementById('atlas-map'),id=>{location.hash=routeFor(id);});}catch{map=null;}
 if(!map){const warning=document.getElementById('map-warning');warning.hidden=false;warning.textContent=t('mapMissing');}
 for(const [id,set] of [['search',v=>query=v],['provider',v=>provider=v],['eligibility',v=>eligibility=v]])document.getElementById(id).addEventListener(id==='search'?'input':'change',e=>{set(e.target.value);renderResults();});
 document.getElementById('include-archived').onchange=e=>{includeArchived=e.target.checked;renderResults();};
 wireRoomFilters('atlas',renderResults);
 document.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>{view=button.dataset.view;renderResults();map?.resize();});renderResults();
}
function monitorCards(b){
 if(deviceSite)return link(profile(b.building_id).pageWatchUrl||b.application_url||b.source_url,t('official'));
 const rows=snapshot?.monitorStatus.filter(m=>m.building_id===b.building_id)||[];
 if(!rows.length&&localLabel(b.building_id))return `<p class="device-check">${esc(localLabel(b.building_id))}</p>`;
 if(!rows.length)return `<div class="notice"><strong>${esc(t(snapshot?'noMonitor':'availabilityUnknown'))}</strong><p>${esc(t(snapshot?'missingMonitor':'disconnected'))}</p></div>`;
 const help={VERIFIED:'verifiedHelp',EXPERIMENTAL:'experimentalHelp',ERROR:'errorHelp',OFFLINE:'offlineHelp'};
 return rows.map(m=>`<article class="monitor-card">${m.status==='VERIFIED'&&!freshMonitor(m)?`<span class="badge error">${esc(t('stale'))}</span>`:badge(m.status)}<p>${esc(t(m.status==='VERIFIED'&&!freshMonitor(m)?'errorHelp':help[m.status]))}</p>${!freshMonitor(m)&&m.status!=='OFFLINE'&&Date.parse(m.last_success)>0?`<p class="warning">${esc(t('stale'))}</p>`:''}<dl>${fact('lastCheck',Date.parse(m.last_checked)>0?date(m.last_checked):t('noCheckRecorded'))}${fact('lastSuccess',Date.parse(m.last_success)>0?date(m.last_success):t('noCheckRecorded'))}</dl>${m.reason&&!document.body.dataset.publicSite?`<details data-state="monitor-${esc(m.monitor_id)}"><summary>${esc(t('source'))}</summary><p>${esc(m.reason)}</p></details>`:''}${link(m.source_url,t('source'))}</article>`).join('');
}
function roomCheck(room){
 const id=room.id.split(':type:')[0];
 const text=localLabel(id,room.id);
 if(!text&&deviceSite&&deviceRow(id))return '<p class="small">'+esc(t('roomUnconfirmed'))+'</p>';
 return text?`<p class="device-check">${esc(text)}</p>`:'';
}
function catalogFactEvidence(room){
 const values=Object.entries(room.refreshedFacts||{});
 if(!values.length)return '';
 const fields={rent_min:'staticRent',rent_max:'staticRent',size_m2:'area',size_min_m2:'area',size_max_m2:'area',capacity:'capacity',private_kitchen:'privateKitchen',private_bathroom:'privateBathroom',furnished:'furnished',allowance_claim:'allowanceClaim',allowance_condition:'allowanceClaim',service_cost_min:'serviceCosts',service_cost_max:'serviceCosts'};
 return '<details data-state="catalog-facts-'+esc(room.id)+'"><summary>'+esc(t('refreshedCatalogFacts'))+'</summary><ul>'+values.map(([key,v])=>'<li>'+esc(t(fields[key]))+' · '+esc(date(v.checked_at))+' · '+link(v.source,t('source'))+'</li>').join('')+'</ul></details>';
}
function catalogAllowance(room){
 const shared=room.private_kitchen===false||room.private_bathroom===false;
 const key=room.allowance_claim===false?'allowanceProviderExcluded':
   shared?(room.allowance_claim===true||room.allowance_condition?'allowanceUnknown':'allowanceShared'):
   room.allowance_condition==='standard_long_contract'?'allowanceStandardContract':
   room.allowance_condition==='personal_conditions'?'allowancePersonal':
   room.allowance_claim===true?'allowanceProviderNotice':
   room.private_kitchen===true&&room.private_bathroom===true?'allowancePrivate':'allowanceUnknown';
 const cls=room.allowance_claim===false?'excluded':room.allowance_condition||room.allowance_claim===true?'conditional':'unknown';
 return '<div class="room-allowance '+cls+'"><span class="room-data-label">'+esc(t('allowanceClaim'))+'</span><p>'+esc(t(key))+'</p>'+link('https://www.belastingdienst.nl/wps/wcm/connect/nl/huurtoeslag/content/voor-welke-woningen-huurtoeslag',t('officialEligibility'))+(room.allowance_source_url?' · '+link(room.allowance_source_url,t('source')):'')+'</div>';
}
function historicalRent(room){
 if(room.rent_min!=null||room.historical_rent_min==null)return '';
 return '<div class="room-data-note"><strong>'+esc(t('historicalRent'))+': '+esc(price(room.historical_rent_min,room.historical_rent_max))+'</strong><p>'+esc(t('effectiveFrom'))+' '+esc(date(room.historical_rent_effective_from))+' · '+esc(t('historicalRentWarning'))+' '+link(room.historical_rent_source_url,t('source'))+'</p></div>';
}
function capacityNote(room){
 const notes={student_capacity_one:'capacityStudentSingle',two_adults_two_children:'capacityFamily',detail_criteria_conflict:'capacityConflict',loft_limit_unclear:'capacityLoft'};
 return room.capacity_restriction?'<div class="room-data-note"><strong>'+esc(t(notes[room.capacity_restriction]||'capacityConflict'))+'</strong>'+(room.capacity_conflict_source_url?' · '+link(room.capacity_conflict_source_url,t('source')):'')+'</div>':'';
}
function catalogRoom(room){return `<article class="room-card"><h3>${esc(room.name)}</h3>${roomCheck(room)}<strong class="room-price">${esc(price(room.rent_min,room.rent_max))}</strong>${historicalRent(room)}${room.rent_basis==='advertised_rent_excl_service_costs'?'<p class="small">'+esc(t('priceExcludingService'))+'</p>':room.rent_basis==='advertised_inclusive_starting_price'?'<p class="small">'+esc(t('priceInclusive'))+'</p>':''}<dl>${fact('area',Number.isFinite(room.size_m2)?`${room.size_m2} m²`:Number.isFinite(room.size_min_m2)&&Number.isFinite(room.size_max_m2)?`${room.size_min_m2}–${room.size_max_m2} m²`:null)}${fact('furnished',bool(room.furnished))}${fact('privateBathroom',bool(room.private_bathroom))}${fact('privateKitchen',bool(room.private_kitchen))}${fact('capacity',room.capacity)}${fact('serviceCosts',room.service_cost_min!=null?price(room.service_cost_min,room.service_cost_max):null)}${fact('monthlyTotal',monthlyTotal(room)?price(monthlyTotal(room).min,monthlyTotal(room).max):t('monthlyTotalUnknown'))}</dl>${monthlyTotal(room)?'<p class="small">'+esc(t('monthlyTotalNote'))+'</p>':''}${capacityNote(room)}${room.service_cost_scope_unknown?'<p class="small">'+esc(t('catalogServiceCostRoomUnknown'))+'</p>':''}${room.service_cost_min!=null?'<p class="small">'+esc(t('serviceFeeSeparate'))+' · '+esc(date(room.service_cost_verified_at))+' '+link(room.service_cost_source_url,t('source'))+'</p>':''}<p class="small">${esc(t('recorded'))}: ${esc(date(room.source_checked_at))}</p>${link(room.source_url,t('source'))}${room.rent_source_url?'<p class="small">'+esc(t('staticRent'))+' · '+esc(date(room.rent_verified_at))+' · '+link(room.rent_source_url,t('source'))+'</p>':''}${room.capacity_source_url?'<p class="small">'+esc(t('capacity'))+' · '+esc(date(room.capacity_verified_at))+' · '+link(room.capacity_source_url,t('source'))+'</p>':''}${catalogAllowance(room)}${catalogFactEvidence(room)}</article>`;}
function listingRows(b){
 if(deviceSite)return '<p>'+esc(t('localResults'))+'</p>';
 if(!snapshot)return `<p class="empty-copy">${esc(t('disconnected'))}</p>`;
 const rows=snapshot.listings.filter(l=>l.building_id===b.building_id),rooms=new Map(snapshot.roomTypes.map(r=>[r.room_type_id,r]));
 return rows.length?rows.map(l=>`<article class="listing-row"><h3>${esc(rooms.get(l.room_type_id)?.name||l.listing_id)}</h3><span class="mini-label">${esc(t(l.entity_type))}</span><dl>${fact('rawState',t(l.availability_status+'State'))}${fact('observedAt',date(l.observed_at))}${fact('staticRent',l.rent===null?price(l.rent_min,l.rent_max):money(l.rent))}</dl>${link(l.original_listing_url,t('source'))}</article>`).join(''):`<p class="empty-copy">${esc(t('noObservations'))}</p>`;
}
function historyHTML(id,limit=historyLimit){
 if(deviceSite)return '<p>'+esc(t('localHistory'))+'</p>';
 if(!snapshot)return `<div class="empty-state">${esc(t('historyUnavailable'))}</div>`;
 const rows=snapshot.history.filter(e=>!id||e.building_id===id).slice().sort((a,b)=>b.observed_at.localeCompare(a.observed_at)||b.sequence-a.sequence);
 if(!rows.length)return `<div class="empty-state">${esc(t('noHistory'))}</div>`;
 return `<p class="small">${esc(t('showing',{shown:Math.min(limit,rows.length),total:rows.length}))}</p><ol class="timeline">${rows.slice(0,limit).map(e=>`<li><div><time datetime="${esc(e.observed_at)}">${esc(date(e.observed_at))}</time><h3>${esc(t(e.type))}</h3>${e.building_id?`<a href="${routeFor(e.building_id)}">${esc(buildingName(e.building_id))}</a>`:`<span>${esc(t('unresolved'))}</span>`}<details data-state="event-${esc(e.event_id)}"><summary>${esc(t('eventDetails'))}</summary><div class="event-values"><div>${esc(t('before'))}<pre>${esc(JSON.stringify(e.before,null,2))}</pre></div><div>${esc(t('after'))}<pre>${esc(JSON.stringify(e.after,null,2))}</pre></div></div></details>${link(e.source_url,t('source'))}</div></li>`).join('')}</ol>${limit<rows.length?`<button type="button" id="load-more">${esc(t('more'))}</button>`:''}`;
}
function wireHistory(id){const more=document.getElementById('load-more');if(more)more.onclick=()=>{historyLimit+=30;document.getElementById('history-results').innerHTML=historyHTML(id);wireHistory(id);};}
function applicationGuidance(info,{fallbackSource=false}={}){
 return `<p>${esc(t('applicationGuidanceNote'))}</p><dl class="facts-grid application-facts">${applicationFields.map(key=>{
  const item=info[key],status=applicationStatus(item);
  const content=item.url?link(item.url,t('applicationField_'+key)):esc(item.text?.[getLanguage()]??item.text?.en??t('applicationStatus_unknown'));
  const sources=item.sources.map((url,i)=>link(url,t('applicationEvidence',{number:i+1}))).join(' · ')||(fallbackSource?link(info.website.url,t('official')):'');
  return `<div class="fact" data-application-field="${key}" data-evidence-status="${status}"><dt>${esc(t('applicationField_'+key))}</dt><dd>${content}</dd><dd class="small">${esc(t('applicationStatus_'+status))}${item.checked?' · '+esc(t('applicationChecked',{date:date(item.checked)})):''}</dd>${sources?`<dd class="small">${sources}</dd>`:''}</div>`;
 }).join('')}</dl>`;
}
const assistant=createAssistant({main,esc,link,guidance:applicationGuidance});
const assistantAvailability=id=>availability({building_id:id});
function renderBuilding(id){
 const b=buildings().find(b=>b.building_id===id);if(!b){main.innerHTML=`<section class="page-heading"><h1>${esc(t('notFound'))}</h1><a href="#/">${esc(t('back'))}</a></section>`;return;}
 document.title=b.name+' · Amsterdam Housing Intelligence';
 const p=profile(id),info=Object.hasOwn(applicationInformation,id)?applicationInformation[id]:null,section=(anchor,title,body)=>`<section class="detail-section" id="${anchor}"><h2>${esc(t(title))}</h2>${body}</section>`;
 main.innerHTML=`<div class="detail-wrap"><a class="back-link" href="#/">← ${esc(t('back'))}</a><header class="building-heading"><div><p class="eyebrow">${esc(providerName(b.provider))}</p><h1>${esc(b.name)}</h1>${id==='campus-diemen'?'<p>'+esc(t('formerCampus'))+'</p>':''}<p>${esc(value(b.address))}</p><p class="availability">${esc(availability(b))}</p>${checkTimes(b.building_id)}</div><div class="official-actions">${link(info?.application.url??b.application_url,t('application'),'button primary')}${link(info?.website.url??b.source_url,t('official'),'button')}</div></header>
 ${photosFor(id).length?`<div class="detail-photos">${photosFor(id).map(photo=>propertyPhoto(photo)).join('')}</div>`:''}
 <nav class="detail-nav" aria-label="${esc(t('detail'))}">${[['about','overview'],['apply','apply'],['rooms','rooms'],['monitor','monitoring'],['history','history'],['sources','sources']].map(([anchor,title])=>`<a href="#${anchor}" data-section="${anchor}">${esc(t(title))}</a>`).join('')}</nav>
 <div class="detail-grid"><div class="detail-content">
 ${['xior-karspeldreef','xior-naritaweg'].includes(id)?`<p class="notice">${esc(t('datedXiorEvidence'))} ${link(info?.website?.url,t('source'))}</p>`:''}
 ${section('about','overview',`<dl class="facts-grid">${fact('staticRent',price(b.rent_min,b.rent_max))}${fact('eligibility',b.student_only===true?t('studentOnly'):b.student_only===false?t('mixed'):t('unknown'))}${fact('recorded',date(p.source_checked_at))}${fact('archive',p.status?t(p.status):null)}</dl>${rentSummaryNote(p)}<p class="small">${esc(t('rentNote'))}</p>${b.latitude===null?`<p>${esc(t('locationMissing'))}</p>`:''}`)}
 ${section('apply','apply',info?`${applicationGuidance(info)}<p><a class="button" href="#/application/${encodeURIComponent(id)}">${esc(t('assistantTitle'))}</a></p>`:`<h3>${esc(t('eligibility'))}</h3><p class="source-text">${esc(id==='campus-diemen'?t('canvasEligibility'):value(p.eligibility_summary||b.eligibility))}</p>${link(b.eligibility_source,t('source'))}<h3>${esc(t('allocation'))}</h3><p class="source-text">${esc(p.allocation_mode?t(p.allocation_mode):t('allocationMissing'))}</p>${link(p.allocation_source_url,t('source'))}<p>${esc(t('applyNote'))}</p>${link(b.application_url,t('application'),'button primary')}<p class="small">${esc(t('sourceText'))}</p>`)}
 ${section('rooms','rooms',`<h3>${esc(t('catalogRooms'))}</h3><p>${esc(t('catalogNote'))}</p>${p.rent_note?'<p class="small">'+esc(p.rent_note)+'</p>':''}${p.catalogRooms?.length?roomFiltersHTML('detail'):''}<p id="room-match-count" class="small" aria-live="polite"></p><div class="room-grid" id="catalog-room-grid"></div><h3>${esc(t('serviceCosts'))}</h3><p>${esc(price(p.service_cost_min,p.service_cost_max))}</p>${serviceSummaryNote(p)}${link(p.housing_source_url,t('source'))}${deviceSite?'':`<h3>${esc(t('liveRooms'))}</h3><p>${esc(value(snapshot?.roomTypes.filter(r=>r.building_id===id).map(r=>r.name).join(' · ')))}</p>`}`)}
 ${section('monitor','monitoring',`<p>${esc(t('monitorIntro'))}</p>${followBuilding(id)}${samplePanel(id)}${monitorCards(b)}<h3>${esc(t('observations'))}</h3>${listingRows(b)}`)}
 ${section('history','history',`<p>${esc(t('historyIntro'))}</p><div id="history-results">${historyHTML(id)}</div>`)}
 ${section('sources','sources',`<p>${esc(t('sourceText'))}</p><dl>${fact('recorded',date(p.source_checked_at))}${fact('rentChecked',date(p.rent_verified_at))}</dl><div class="source-links">${link(b.source_url,t('official'))}${link(b.eligibility_source,t('eligibility'))}${link(p.rent_source,t('staticRent'))}${link(p.allocation_source_url,t('allocation'))}</div>`)}
 </div><aside class="detail-aside"><h2>${esc(t('map'))}</h2><div id="detail-map" class="detail-map" aria-label="${esc(t('map'))}"></div><p id="map-warning" class="map-warning" hidden></p><p>${esc(t(b.latitude===null?'locationMissing':'mapNote'))}</p><p class="small source-text">${esc(p.location_note||'')}</p></aside></div></div>`;
 document.querySelectorAll('[data-section]').forEach(a=>a.onclick=e=>{e.preventDefault();const section=document.getElementById(a.dataset.section);section.scrollIntoView({behavior:'smooth'});section.tabIndex=-1;section.focus({preventScroll:true});});
 if(b.latitude!==null){try{map=createAtlasMap(document.getElementById('detail-map'),()=>{});map?.update([mapRow(b)]);}catch{map=null;}}else document.getElementById('detail-map').hidden=true;
 const updateRooms=()=>{
  const rooms=matchingRooms(p.catalogRooms,roomFilters),count=document.getElementById('room-match-count');
  count.textContent=p.catalogRooms?.length?t('roomMatches',{count:rooms.length}):'';
  document.getElementById('catalog-room-grid').innerHTML=rooms.length?rooms.map(catalogRoom).join(''):'<p class="empty-copy">'+esc(t(p.catalogRooms?.length?'roomNoMatches':'noRooms'))+'</p>';
 };
 wireRoomFilters('detail',updateRooms);updateRooms();
 wireHistory(id);
}
let listingSearch='', listingProvider='', listingState='', discoveryMap=window.matchMedia('(min-width: 900px)').matches;
let lead=null,leadTimer;
function activeLead(){
 return lead&&lead.observedAt<=Date.now()&&Date.now()-lead.observedAt<300000;
}
async function refreshLead(){
 if(deviceSite||!document.body.dataset.preview)return;
 try{
  const response=await fetch('/api/lead',{cache:'no-store',signal:AbortSignal.timeout(4000)});
  const data=response.ok?await response.json():null;
  lead=Number.isSafeInteger(data?.remaining)&&data.remaining>0&&Number.isSafeInteger(data.observedAt)?data:null;
 }catch{lead=null;}
 clearTimeout(leadTimer);
 if(!activeLead()){lead=null;return;}
 leadTimer=setTimeout(()=>{lead=null;renderPreservingView();},Math.max(1,lead.observedAt+300000-Date.now()));
}
function clue(b){
 if(b?.building_id!=='se-minervahaven'||!activeLead())return '';
 return `<article class="room-lead"><span class="lead-tag">◇ ${esc(t('leadCheck'))}</span>
 <h3>${esc(b.name)}</h3><p>${esc(t('leadDetail',{count:lead.remaining}))} · ${esc(new Intl.DateTimeFormat(getLanguage(),{dateStyle:'medium',timeStyle:'long',timeZone:'Europe/Amsterdam'}).format(lead.observedAt))}</p>
 ${link(b.application_url,t('source'))}</article>`;
}
function coverage(){
 const rows=buildings().filter(b=>profile(b.building_id).monitorSupported||['campus-diemen','xior-brinktoren'].includes(b.building_id));
 return `<section class="coverage"><h2>${esc(t('coverageTitle'))}</h2>${rows.map(b=>{
 const type=b.provider==='xior'?'manualWatch':profile(b.building_id).pageWatchUrl||b.building_id==='campus-diemen'?'pageWatch':b.building_id==='se-minervahaven'?'cardWatch':'roomWatch';
 return `<a href="${routeFor(b.building_id)}"><strong>${esc(b.name)}</strong><span>${esc(localLabel(b.building_id)||t(type))} ↗</span></a>`;
 }).join('')}</section>`;
}
function allocationNote(id){
 const rule=applicationInformation[id]?.allocation;
 if(rule?.status!=='verified'||!rule.text?.[getLanguage()])return '';
 return `<p class="small">${esc(rule.text[getLanguage()])} ${link(rule.sources[0],t('source'))}</p>`;
}
function localNotices(){
 if(!extensionPage||!localStatus?.enabled)return '';
 return localStatus.rows.map(row=>{
  const fresh=row.expiresAt>=Date.now()&&row.lastCheck<=Date.now();
  if(row.id==='xior-brinktoren'){
   const label=fresh&&row.status==='healthy'?'localExperiment':'noticeUnknown';
   return '<section class="monitor-card local-notice"><h2><a href="'+routeFor(row.id)+'">'+esc(buildingName(row.id))+'</a></h2><p>'+esc(t(label))+'</p><dl>'+fact('lastCheck',row.lastCheck?date(new Date(row.lastCheck).toISOString()):t('noCheckRecorded'))+'</dl></section>';
  }
  if(row.id==='canvas-diemen'||profile(row.id)?.pageWatchUrl){
   const building=row.id==='canvas-diemen'?'campus-diemen':row.id;
   const label=!fresh||!row.pageSignal?'noticeUnknown':row.pageSignal==='noHomes'?'noticeClosed':row.pageSignal==='noticeOnly'?'pageWatch':'noticeReview';
   return '<section class="monitor-card local-notice"><h2><a href="'+routeFor(building)+'">'+esc(buildingName(building))+'</a></h2><p>'+esc(t('pageNotice'))+'</p><p>'+esc(t(label))+'</p><dl>'+fact('lastCheck',row.lastCheck?date(new Date(row.lastCheck).toISOString()):t('noCheckRecorded'))+'</dl></section>';
  }
  if(!fresh||!row.hints?.length)return '';
  return '<section class="monitor-card local-notice"><p>'+esc(t('partialNotice'))+'</p>'+row.hints.map(h=>link(h.url,h.name+' · '+t('noticeReview'))).join(' ')+'<p>'+esc(date(new Date(row.lastCheck).toISOString()))+'</p></section>';
 }).join('');
}
function localAccess(){
 if(legacyPage)return samplePanel();
 if(extensionPage)return `<p class="local-access"><a class="button" href="dashboard.html#monitor">${esc(t('localManage'))}</a></p>${localNotices()}`;
 if(!document.body.dataset.publicSite)return '';
 if(pairing){
  const label=!pairing.linked?'watchReady':pairing.enabled?'watchEnabled':'watchIdle';
  return `<section class="local-access paired"><div><h2>✓ ${esc(t(label))}</h2>
  <p>${esc(t(pairing.linked?'checkHelp':'watchPrompt'))}</p>
  <a class="button primary" href="#/monitoring">${esc(t('monitoring'))} →</a></div></section>`;
 }
 return `<section class="local-access setup"><details class="pc-install" data-state="pc-install" ${window.matchMedia('(min-width: 900px)').matches?'open':''}><summary>${esc(t('setupCollapsed'))}</summary><div>
 <strong class="setup-state" role="status">${esc(t('installMissing'))}</strong>
 <h2>${esc(t(downloaded?'installNext':'watchPackage'))}</h2><p>${esc(t('installLead'))} · v1.5.6</p>
 <a id="get-extension" class="button ${downloaded?'':'primary'}" href="website/ahi-extension.zip" download="AHI-1.5.6.zip">↓ ${esc(t(downloaded?'installAgain':'downloadLocal'))}</a>
 <ol><li>${esc(t('installZip'))}</li>
 <li>${esc(t('watchOpen'))}<br><code>chrome://extensions</code> <button type="button" id="copy-address">${esc(t('watchCopy'))}</button><br>${esc(t('loadStep'))}</li>
 <li>${esc(t('watchGuide'))}</li></ol>
 <button id="reconnect-tab" type="button">${esc(t('installDetect'))}</button>
 <details data-state="local-install"><summary>${esc(t('setupSteps'))}</summary>
 <p>${esc(t('checkHelp'))}</p><p>${esc(t('localPrivacy'))}</p></details></div></details></section>`;
}
function renderDiscovery(){
 const monitors=new Map((snapshot?.monitorStatus??[]).map(row=>[row.monitor_id,row]));
 const open=new Set(buildings().flatMap(b=>buildingAvailability(snapshot,b.building_id).listings.map(l=>l.listing_id)));
 const rooms=new Map((snapshot?.roomTypes??[]).map(r=>[r.room_type_id,r.name]));
 const rows=(snapshot?.listings??[]).map(l=>{
  const monitor=monitors.get(l.monitor_id);
  const age=Date.now()-Date.parse(l.observed_at);
  const stale=(legacyPage&&monitor&&age>monitor.freshness_threshold_ms)||monitor?.status==='VERIFIED'&&(!freshMonitor(monitor)||age>monitor.freshness_threshold_ms);
  const status=open.has(l.listing_id)?'confirmedListing':stale?'stale':
    monitor?.status==='VERIFIED'&&l.observation_fresh&&l.availability_status!=='unknown'?'recentListing':'unknown';
  return {l,monitor,status,name:buildingName(l.building_id),room:rooms.get(l.room_type_id)};
 }).sort((a,b)=>Number(b.status==='confirmedListing')-Number(a.status==='confirmedListing')||Date.parse(b.l.observed_at)-Date.parse(a.l.observed_at));
 main.innerHTML=`<div class="discovery-entry"><section class="page-heading"><div class="city-kicker">AMS &nbsp; / &nbsp; ${esc(t(deviceSite?'buildingsNav':'cityGuide'))}</div><h1>${esc(t(deviceSite?'cityGuide':legacyPage?'localArchive':'liveListings'))}</h1><p>${esc(t(deviceSite?'deviceIntro':'listingIntro'))}</p>
 ${deviceSite?'':'<p>'+esc(t('browseLead'))+'</p>'}<a class="button primary" href="#/atlas">${esc(t('exploreHomes'))}</a>
 <button type="button" id="discovery-map-toggle" aria-pressed="${discoveryMap}">${esc(t('map'))}</button> <a href="#/monitoring">${esc(t('availabilityNav'))}</a></section>
 ${localAccess()}</div>
 <section class="filter-bar"><label>${esc(t('search'))}<input id="listing-search" type="search" value="${esc(listingSearch)}"></label>
 <label>${esc(t('provider'))}<select id="listing-provider"><option value="">${esc(t('allProviders'))}</option>${catalog.providers.map(p=>`<option value="${esc(p.id)}"${p.id===listingProvider?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
 <label ${deviceSite?'hidden':''}>${esc(t('rawState'))}<select id="listing-state"><option value="">${esc(t('allListingStates'))}</option>${['confirmedListing','recentListing','unknown','stale'].map(k=>`<option value="${k}"${k===listingState?' selected':''}>${esc(t(k))}</option>`).join('')}</select></label></section>
 <div class="discovery-layout" data-map="${discoveryMap}"><section id="discovery-results" aria-live="polite"></section>
 ${discoveryMap?'<div id="discovery-map" role="region" aria-label="'+esc(t('map'))+'"></div>':''}</div>`;
 document.getElementById('discovery-map-toggle').onclick=()=>{discoveryMap=!discoveryMap;renderPreservingView();};
 if(discoveryMap)try{map=createAtlasMap(document.getElementById('discovery-map'),id=>{location.hash=routeFor(id);});}catch{
  document.getElementById('discovery-map').textContent=t('mapMissing');
 }
 const update=()=>{
  if(document.body.dataset.publicSite&&(!snapshot||!rows.length&&!listingState)){
   const matches=buildings().filter(b=>(!listingProvider||b.provider===listingProvider)&&
    [b.name,b.address,providerName(b.provider),b.building_id==='campus-diemen'?t('formerCampus'):''].join(' ').toLocaleLowerCase().includes(listingSearch.trim().toLocaleLowerCase()));
   const hint=matches.map(clue).join('');
   document.getElementById('listing-state').disabled=!snapshot;
   map?.update(matches.map(b=>({...mapRow(b),signal:clue(b)?'hint':''})));
   document.getElementById('discovery-results').innerHTML=`${hint||`<div class="empty-state"><p>${esc(t(deviceSite?'localResults':'listingEmpty'))}</p></div>`}
    <h2>${esc(t('buildingsNav'))} · ${esc(t('results',{count:matches.length}))}</h2>
    <div class="directory">${matches.map(b=>`<a href="${routeFor(b.building_id)}"><strong>${esc(b.name)}</strong><span>${esc(b.address||providerName(b.provider))}</span><small>${esc(availability(b))}</small>${checkTimes(b.building_id)}</a>`).join('')||esc(t('noResults'))}</div>`;
   return;
  }
  const filtered=rows.filter(({l,status,name,room})=>(!listingProvider||l.provider===listingProvider)&&(!listingState||status===listingState)&&
   [name,room,l.unit_id,providerName(l.provider)].join(' ').toLocaleLowerCase().includes(listingSearch.trim().toLocaleLowerCase()));
  const matchingBuildings=new Set(filtered.map(row=>row.l.building_id));
  const hint=buildings().find(b=>clue(b)&&!listingState&&(!listingProvider||listingProvider===b.provider)&&[b.name,b.address,providerName(b.provider)].join(' ').toLowerCase().includes(listingSearch.trim().toLowerCase()));
  if(hint)matchingBuildings.add(hint.building_id);
  const verified=new Set(filtered.filter(r=>r.status==='confirmedListing').map(r=>r.l.building_id));
  map?.update(buildings().filter(b=>matchingBuildings.has(b.building_id)).map(b=>({...mapRow(b),signal:verified.has(b.building_id)?'confirmed':hint===b?'hint':''})));
  document.getElementById('discovery-results').innerHTML=`${clue(hint)}<h2>${esc(t('observationCount',{count:filtered.length}))}</h2>`+
   (filtered.length?filtered.map(({l,monitor,status,name,room})=>`<article class="listing-row discovery-row">
   <span class="badge ${status==='confirmedListing'?'verified':'neutral'}">${esc(t(status==='recentListing'&&l.availability_status==='unavailable'?'noOpeningSeen':status))}</span>
   ${localLabel(l.building_id)?`<p class="device-check">${esc(localLabel(l.building_id))}</p>`:''}
   <h3><a href="${routeFor(l.building_id)}">${esc(room||name)}</a></h3><p>${esc(name)} · ${esc(providerName(l.provider))}</p>
   <dl>${fact('staticRent',Number.isFinite(l.rent)?money(l.rent):price(l.rent_min,l.rent_max))}
   ${fact('area',Number.isFinite(l.surface_area)?`${l.surface_area} m²`:null)}
   ${fact('listingMoveIn',l.available_date?date(l.available_date):null)}${fact('listingUnit',l.unit_id)}
   ${fact('observationTime',date(l.observed_at))}
   ${fact('lastSuccess',monitor?.last_success?date(monitor.last_success):null)}</dl>
   ${allocationNote(l.building_id)}
   ${link(l.booking_url,t('application'))||link(l.original_listing_url,t('source'))}</article>`).join(''):
   `<div class="empty-state"><p>${esc(t(rows.length?'noResults':'listingEmpty'))}</p><a href="#/atlas">${esc(t('buildingsNav'))} →</a></div>`);
 };
 for(const [id,event,set] of [['listing-search','input',v=>listingSearch=v],['listing-provider','change',v=>listingProvider=v],['listing-state','change',v=>listingState=v]])
  document.getElementById(id).addEventListener(event,e=>{set(e.target.value);update();});
 update();
}
async function refreshMonitoring(){
 if(deviceSite||legacyPage||extensionPage||monitoringBusy||route().page!=='monitoring')return;
 monitoringBusy=true;
 try{
  const response=await fetch('/api/monitoring',{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Telemetry unavailable');
  const row=await response.json();
  if(row.mode!=='fixture'||!['online','stale'].includes(row.state)||!Array.isArray(row.activity)||!Array.isArray(row.sources))throw Error('Invalid telemetry');
  monitoringEvidence=row;
 }catch{monitoringEvidence=null;}
 finally{monitoringBusy=false;if(route().page==='monitoring'&&catalog)renderPreservingView();}
}
function runtimeEvidence(){
 const m=monitoringEvidence;
 if(!m)return `<section class="notice">${esc(t('telemetryUnavailable'))}</section>`;
 const cloud=m.provenance==='cloud-fixture';
 const status=m.state==='online'&&Date.now()-Date.parse(m.lastSuccess)<300000?'runtimeOnline':'stale';
 const time=stamp=>stamp?date(stamp):t('unknown');
 return `<section class="notice" id="runtime-evidence"><h2>${esc(t(cloud?'cloudFixtureRuntime':'fixtureRuntime'))}</h2><p>${esc(t(status))}</p>
 <dl class="facts-grid">${fact('lastCheck',time(m.lastCheck))}${fact('lastSuccess',time(m.lastSuccess))}
 ${cloud?fact('runtimePublished',time(m.publishedAt)):fact('runtimeStarted',time(m.startedAt))}${fact('runtimeRuns',m.executions)}${fact('runtimeSuccess',m.successes)}
 ${fact('runtimeFailures',m.failures)}${fact('realSourcesEnabled',m.enabledRealSources)}
 ${fact('realSourcesQualified',m.qualifiedSources)}${fact('confirmedListing',m.confirmedAvailable)}</dl>
 ${cloud?'':`<h3>${esc(t('runtimeSources'))}</h3><ul>${m.sources.map(x=>`<li><strong>${esc(buildingName(x.buildingId))}</strong> ·
 ${esc(t(x.enabled?'fixtureRuntime':'OFFLINE'))} · ${esc(t('lastSuccess'))} ${esc(time(x.lastSuccess))}
 <dl>${fact('lastCheck',time(x.lastCheck))}${fact('runtimeNext',time(x.nextCheck))}${fact('runtimeInterval',x.intervalMs/1000)}
 ${fact('runtimeObserved',x.observed)}${fact('runtimeUnhealthy',x.consecutiveUnhealthy)}</dl></li>`).join('')}</ul>`}
 <h3>${esc(t('runtimeActivity'))}</h3><ol>${m.activity.map(x=>`<li>${esc(time(x.at))} · ${cloud?'':esc(x.targetId)+' · '}${esc(t(cloud?'cloudFixtureRuntime':'fixtureRuntime'))} · ${esc(t('run_'+x.status))}</li>`).join('')}</ol></section>`;
}
function renderMonitoring(){main.innerHTML=`<section class="page-heading"><p class="eyebrow">Amsterdam Housing Intelligence</p><h1>${esc(t('monitoring'))}</h1><p>${esc(t('monitorIntro'))}</p><p><a href="#/alerts">${esc(t(deviceSite?'navAlerts':'emailAlertsDetails'))}</a></p></section>${localAccess()}${deviceSite||extensionPage||legacyPage?'':coverage()+clue(buildings().find(b=>b.building_id==='se-minervahaven'))+runtimeEvidence()}<div class="monitor-grid">${buildings().filter(b=>deviceSite?supported(b.building_id):localStatus?.enabled?snapshot?.monitorStatus.some(m=>m.building_id===b.building_id&&localStatus.rows.some(r=>r.id===m.monitor_id)):profile(b.building_id).monitorSupported||snapshot?.monitorStatus.some(m=>m.building_id===b.building_id)).map(b=>`<section class="monitor-building"><h2><a href="${routeFor(b.building_id)}">${esc(b.name)}</a></h2><p class="availability">${esc(availability(b))}</p>${checkTimes(b.building_id)}${monitorCards(b)}</section>`).join('')}</div>`;}
function renderHistory(){
 if(deviceSite){
  main.innerHTML='<section class="page-heading"><h1>'+esc(t('history'))+'</h1><p>'+esc(t('localHistory'))+'</p></section>'+localAccess();
  return;
 }
 main.innerHTML=`<section class="page-heading"><p class="eyebrow">Amsterdam Housing Intelligence</p><h1>${esc(t('history'))}</h1><p>${esc(t('historyIntro'))}</p><label>${esc(t('allBuildings'))}<select id="history-building"><option value="">${esc(t('allBuildings'))}</option>${buildings().map(b=>`<option value="${esc(b.building_id)}" ${historyBuilding===b.building_id?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label></section><section class="history-page" id="history-results">${historyHTML(historyBuilding)}</section>`;document.getElementById('history-building').onchange=e=>{historyBuilding=e.target.value;historyLimit=30;document.getElementById('history-results').innerHTML=historyHTML(historyBuilding);wireHistory(historyBuilding);};wireHistory(historyBuilding);}
function renderAlerts(){
 if(deviceSite){main.innerHTML='<section class="page-heading"><h1>'+esc(t('navAlerts'))+'</h1><p>'+esc(t('deviceAlerts'))+'</p></section>'+localAccess();return;}
 const localConsole=!document.body.dataset.publicSite;
 main.innerHTML=`<section class="page-heading"><h1>${esc(t('navAlerts'))}</h1><p>${esc(t(localConsole?'alertsHelp':subscriptionPortal?'publicAlertsPortalHelp':'publicAlertsUnavailable'))}</p>${localConsole?'<a href="dashboard.html#alerts">'+esc(t('navAlerts'))+' →</a>':subscriptionPortal?link(subscriptionPortal,t('openSubscriptionPortal'),'button'):''}</section>`;
}
function render(){
 map?.destroy();map=null;navigation();document.title='Amsterdam Housing Intelligence';
 if(!catalog){main.innerHTML=`<section class="page-heading"><h1>${esc(t(catalogFailed?'catalogError':'catalogLoading'))}</h1>${catalogFailed?`<button id="catalog-retry">${esc(t('retry'))}</button>`:''}</section>`;const retry=document.getElementById('catalog-retry');if(retry)retry.onclick=loadCatalog;return;}
 const {page,id}=route();if(page!=='application')assistant.leave();if(page==='application')assistant.render(catalog,id,assistantAvailability);else if(page==='buildings')renderBuilding(id);else if(page==='monitoring')renderMonitoring();else if(page==='history')renderHistory();else if(page==='alerts')renderAlerts();else if(page==='listings')renderDiscovery();else renderAtlas();
 if(['listings','atlas','map','buildings'].includes(page))main.insertAdjacentHTML('afterbegin',catalogSyncNotice());
}
async function loadCatalog(){if(catalogBusy)return;catalogBusy=true;catalogFailed=false;render();try{baseCatalog=await client.readCatalog();catalog=baseCatalog;}catch{catalogFailed=true;}finally{catalogBusy=false;}render();}
// Only website metadata is refreshed. Static directory survives endpoint outages.
async function refreshCatalogFacts(){
 if(!baseCatalog||catalogFactsBusy||extensionPage||!document.body.dataset.publicSite||document.hidden)return;
 catalogFactsBusy=true;
 try{
  const next=await client.readCatalogFactsWithStatus(baseCatalog,{cached:catalogCache});
  const changed=JSON.stringify(next.catalog)!==JSON.stringify(catalog)||next.status!==catalogSync||next.receivedAt!==catalogSyncAt;
  catalog=next.catalog;catalogSync=next.status;catalogSyncAt=next.receivedAt;catalogCache=next.cache;
  try{if(catalogCache){const raw=JSON.stringify(catalogCache);if(raw.length<=300000)sessionStorage.setItem(catalogCacheKey,raw);else sessionStorage.removeItem(catalogCacheKey);}else sessionStorage.removeItem(catalogCacheKey);}catch{}
  if(changed)renderPreservingView();
 }finally{catalogFactsBusy=false;}
}
// Background reads must not reset a user's map, expanded events or text cursor.
function renderPreservingView(){
 if(route().page==='application'&&main.querySelector('#assistant-form')){
  navigation();assistant.updateAvailability(assistantAvailability);return;
 }
 const active=document.activeElement,focusId=active?.id;
 const selection=active?.tagName==='INPUT'&&active.type==='search'?[active.selectionStart,active.selectionEnd]:null;
 const scroll={left:window.scrollX,top:window.scrollY};
 const expanded=new Set([...document.querySelectorAll('details[data-state][open]')].map(n=>n.dataset.state));
 let camera;try{camera=map?.getView();}catch{} // A map with no coordinates has no view yet.
 render();map?.restoreView(camera);
 for(const node of document.querySelectorAll('details[data-state]'))node.open=expanded.has(node.dataset.state);
 const replacement=focusId?document.getElementById(focusId):null;
 replacement?.focus({preventScroll:true});
 if(selection&&replacement?.setSelectionRange)replacement.setSelectionRange(...selection);
 window.scrollTo({...scroll,behavior:'instant'});
}
function scheduleExpiry(){
 clearTimeout(freshnessTimer);if(!snapshot)return;
 const now=Date.now(),deadlines=snapshot.monitorStatus.flatMap(m=>['last_checked','last_success','evaluated_at'].map(k=>Date.parse(m[k])+m.freshness_threshold_ms+1)).filter(time=>Number.isFinite(time)&&time>now);
 for(const row of samples)if(row.until>=now)deadlines.push(row.until+1);
 for(const row of localStatus?.rows||[])if(row.expiresAt>=now)deadlines.push(row.expiresAt+1);
 if(deadlines.length)freshnessTimer=setTimeout(()=>{renderPreservingView();scheduleExpiry();},Math.min(2147483647,Math.min(...deadlines)-now));
}
async function refreshLive(){
 if(deviceSite){if(catalog)renderPreservingView();else navigation();return;}
 if(loading)return;loading=true;connection='checking';navigation();
 void refreshMonitoring();
 const signalRead=refreshLead();
 localStatus=null;samples=[];
 try{snapshot=await client.readLive();
 if(legacyPage){
  const {localMonitor,localObservations}=await import('../local-bridge.js');
  samples=await localMonitor('get-state').then(s=>localObservations(s)).catch(()=>[]);
 }
 if(extensionPage)localStatus=await client.readLocalStatus().catch(()=>null);connection='connected';}catch{snapshot=null;connection='disconnected';}
 finally{await signalRead;loading=false;scheduleExpiry();renderPreservingView();}
}
main.addEventListener('click',async e=>{
 if(e.target.id==='get-extension'){
  downloaded=true;
  returnAfter=Date.now();
  try{sessionStorage.setItem('ahi-download','1.5.6');}catch{}
  setTimeout(renderPreservingView,0);
  return;
 }
 if(e.target.id==='reconnect-tab'){location.reload();return;}
 if(e.target.id!=='copy-address')return;
 const button=e.target;
 try{await navigator.clipboard.writeText('chrome://extensions');button.textContent=t('watchCopied');}
 catch{const range=document.createRange();range.selectNodeContents(button.previousElementSibling);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);}
});
document.querySelector('.skip-link').onclick=e=>{e.preventDefault();main.focus({preventScroll:true});main.scrollIntoView();};
window.addEventListener('hashchange',()=>{historyLimit=30;void refreshMonitoring();if(route().page==='map')view='map';else if(route().page==='atlas')view='list';render();main.focus({preventScroll:true});window.scrollTo(0,0);});
window.addEventListener('resize',()=>map?.resize());
document.getElementById('language').onchange=e=>{setLanguage(e.target.value);render();};
function checkReturn(event){
 if(document.hidden)return;
 // A newly installed content script needs a new document. Only reload once
 // after a user-initiated download, never while editing a form or filters.
 if(returnAfter&&!pairing&&Date.now()-returnAfter>5000&&Date.now()-returnAfter<900000&&
    ['listings','monitoring'].includes(route().page)&&!listingSearch&&!listingProvider&&!listingState){
  returnAfter=0;location.reload();return;
 }
 if(event.type==='visibilitychange'){void refreshCatalogFacts();refreshLive();}
}
document.addEventListener('visibilitychange',checkReturn);
window.addEventListener('focus',checkReturn);
// Re-evaluate freshness even without a successful refresh; read-only, never starts monitoring.
setInterval(()=>{if(!deviceSite&&!document.hidden)refreshLive();},60000);
await loadCatalog();
void refreshCatalogFacts();
setInterval(refreshCatalogFacts,300000);
if(extensionPage){
 let busy=false;
 const check=async()=>{
  if(busy||document.hidden)return;
  busy=true;
  try{updatePairing((await client.readLocalStatus())?.siteSummary||null);}
  catch{updatePairing(null);}
  finally{busy=false;}
 };
 void check();
 setInterval(check,5000);
 document.addEventListener('visibilitychange',check);
}
if(!deviceSite&&document.body.dataset.publicSite)client.readSubscriptionPortal().then(url=>{
 subscriptionPortal=url;
 if(['alerts','buildings'].includes(route().page)&&catalog)renderPreservingView();
 else if(catalog&&document.getElementById('building-list'))renderResults();
}).catch(()=>{}); // Missing or invalid portal configuration stays closed.
refreshLive();
