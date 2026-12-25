import {displayState,icon} from './presentation.js';
import {watchMode,watchModes} from '../model/watch-mode.js';
import {monthlyCost,buildingCost,compareCost,priceTrust} from '../gis/budget.js';
import {propertyPhotos} from './property-photos.js';
import {createAssistant} from './assistant-view.js';
import {applicationFields,applicationInformation,applicationStatus} from './application-info.js';
import {createWebsiteClient,buildingAvailability,freshMonitor,websiteBuildings} from '../model/website-client.js';
import {t,getLanguage,setLanguage,date,price,money} from './messages.js';
import {createAtlasMap} from './map.js';
const portfolio=document.body.dataset.portfolio==='true';
const linkedPortfolio=portfolio&&document.body.dataset.localStatus==='true';
const deviceSite=document.body.dataset.deviceSite==='true';
const extensionPage=location.protocol==='chrome-extension:';
const client=createWebsiteClient(),main=document.getElementById('main');
let localStatus=null,subscriptionPortal=null, monitoringEvidence=null, monitoringBusy=false;
let catalog=null,snapshot=null,connection='checking',catalogFailed=false,map=null,loading=false,catalogBusy=false,freshnessTimer;
let query='',provider='',eligibility='',view=location.hash==='#/map'?'map':'list',includeArchived=false,historyBuilding='',historyLimit=30;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const value=v=>v===null||v===undefined||v===''?t('unknown'):String(v);
const bool=v=>v===true?t('yes'):v===false?t('no'):t('unknown');
const link=(url,label,css='source-link')=>{try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return '';return `<a class="${css}" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;}catch{return '';}};
const photosFor=id=>Object.hasOwn(propertyPhotos,id)?propertyPhotos[id]:[];
function propertyPhoto(photo,{className='',priority=false}={}){
 const illustration=photo.kind==='aiView';
 const label=illustration?t('aiView'):photo.kind?t(photo.kind)+' · '+photo.year:'© '+photo.author;
 const subject=photo.kind?t(photo.kind)+' · '+photo.subject:photo.subject;
 const image=`<img width="800" height="560" src="website/photos/${esc(photo.file)}" alt="${esc(subject)}" ${priority?'fetchpriority="high"':'loading="lazy"'} decoding="async">`;
 const credit=illustration
  ? esc(t('aiReference'))+' '+link(photo.source,photo.author)+' ('+photo.year+') · '+link(photo.licenseUrl,photo.license)
  : photo.year+' · '+link(photo.source,photo.author)+' · '+link(photo.licenseUrl,photo.license)+(photo.original?'':' · '+esc(t(photo.panorama?'panoramaView':'photoAdaptation')));
 return `<figure class="property-photo ${className}">${image}<figcaption>${className?'<details><summary>'+esc(label)+'</summary>':''}${esc(subject)} · ${credit}${className?'</details>':''}</figcaption></figure>`;
}
const routeFor=id=>'#/buildings/'+encodeURIComponent(id);
const buildings=()=>websiteBuildings(catalog,snapshot);
const profile=id=>catalog?.profiles[id]||{};
const providerName=id=>catalog?.providers.find(p=>p.id===id)?.name||id;
const buildingName=id=>buildings().find(b=>b.building_id===id)?.name||t('unresolved');
const fact=(label,content)=>`<div class="fact"><dt>${esc(t(label))}</dt><dd>${esc(value(content))}</dd></div>`;
// Once per homepage document. Navigation, filters and translations only repaint.
let homeViews;
function paintHomeViews(){
 const badge=document.getElementById('home-views');
 if(!badge||!homeViews)return;
 badge.textContent=t('homeViews',{count:homeViews.toLocaleString(getLanguage())});
 badge.hidden=false;
}
async function countHomepage(){
 if(location.origin!=='https://amsterdam-housing-intelligence.housing-watch.workers.dev'||
    !['/','/index.html'].includes(location.pathname)||route().page!=='explore'||
    window.top!==window.self)return;
 try{
  const result=await fetch('/api/home-views',{method:'POST',credentials:'omit',referrerPolicy:'origin',
   headers:{'X-AHI-View':'home'},signal:AbortSignal.timeout(5000)});
  if(!result.ok)return;
  const {total}=await result.json();
  if(!Number.isSafeInteger(total)||total<1)return;
  homeViews=total;
  paintHomeViews();
 }catch{/* Never retry a possibly committed view. The directory works independently. */}
}
if(document.prerendering)document.addEventListener('prerenderingchange',countHomepage,{once:true});
else void countHomepage();

function route(){const parts=location.hash.slice(1).split('/').filter(Boolean);let id=null;try{id=decodeURIComponent(parts[1]||'');}catch{}return {page:parts[0]||'explore',id};}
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
let pairing=null,pairTimer,phaseTimer,wasRunning=false;
function linkedState(){
 if(!pairing)return 'localDisconnected';
 if(!pairing.linked)return 'localDisabled';
 if(!pairing.enabled)return wasRunning?'localStoppedHere':'localIdle';
 return 'watchEnabled';
}
let downloaded=false,returnAfter=0;
try{downloaded=sessionStorage.getItem('ahi-download')==='1.5.7';}catch{}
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
 if(linkedPortfolio)return t(pairing?.enabled?'notSelected':linkedState());
 if(portfolio)return t('portfolioOnly');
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
 if(next?.enabled)wasRunning=true;
 if(!next?.linked)wasRunning=false;
 pairing=next;
 clearTimeout(phaseTimer);
 const now=Date.now(),expiry=next?.rows?.map(r=>r.until).filter(t=>Number.isSafeInteger(t)&&t>now&&t-now<=3600000);
 if(expiry?.length)phaseTimer=setTimeout(()=>{if(catalog)renderPreservingView();},Math.min(...expiry)-now+1);
 if(changed&&catalog)renderPreservingView();
}
if((!portfolio||linkedPortfolio)&&document.body.dataset.publicSite){
 window.addEventListener('message',e=>{
  const data=e.data;
  if(e.source!==window||e.origin!==location.origin||data?.channel!=='ahi-site-status-1'||typeof data.linked!=='boolean')return;
  if(data.linked&&(typeof data.enabled!=='boolean'||!Array.isArray(data.rows)||data.rows.length>18||
    data.rows.some(r=>!r||!Object.hasOwn(watchModes,r.id)||!pairLabels.has(r.status))||
    new Set(data.rows.map(r=>r.id)).size!==data.rows.length))return;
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

 document.querySelector('.skip-link').textContent=t('skip');
 document.getElementById('language').value=getLanguage();document.getElementById('language-label').textContent=t('language');
 const page=route().page,publicSite=Boolean(document.body.dataset.publicSite);
 const tabs=[['explore','explore','#/'],['history','history','#/history'],['alerts','navAlerts','#/alerts'],['application','assistNav','#/application']];
 const active=['atlas','map','buildings','listings'].includes(page)?'explore':page;
 const menu=document.getElementById('navigation');
 menu.innerHTML=tabs.map(([key,label,url])=>`<a href="${url}" ${active===key?'aria-current="page"':''}>${esc(t(label))}</a>`).join('')+
 `<a class="monitor-link" href="#/monitoring" ${page==='monitoring'?'aria-current="page"':''}>${icon('pulse')}${esc(t('shortMonitor'))}</a>
 ${publicSite?'':`<a href="validation.html">${icon('shield')}${esc(t('navValidation'))}</a>`}
 <details class="popover menu" data-state="tools"><summary aria-label="${esc(t('tools'))}">•••</summary>
 <div class="pop-card"><button type="button" data-notice>${esc(t('noticeTitle'))}</button><a href="#/listings">${esc(t('feedLink'))}</a><a href="#/map">${esc(t('map'))}</a>
 ${publicSite?'':`<a href="dashboard.html">${esc(t('navMonitor'))}</a><a href="gis.html">${esc(t('navGis'))}</a>
 <a href="history.html">${esc(t('localExport'))}</a><a href="dashboard.html#alerts">${esc(t('localSettings'))}</a>`}</div></details>`;
 document.querySelector('.language-icon').innerHTML=icon('globe');

 const notice=document.getElementById('project-notice');
 notice.innerHTML=`<h2 id="notice-title">${esc(t('noticeTitle'))}</h2>
  ${['noticeProject','noticeFacts','noticeMonitoring','noticeData','noticeApplications','noticeRights'].map(key=>'<p>'+esc(t(key))+'</p>').join('')}
  <form method="dialog"><button class="button primary">${esc(t('noticeClose'))}</button></form>`;
 document.getElementById('footer').innerHTML=esc(t('footer'))+' · <button type="button" data-notice>'+esc(t('noticeTitle'))+'</button>';
 for(const button of document.querySelectorAll('[data-notice]'))button.onclick=()=>{
  const panel=button.closest('details');
  if(panel){panel.open=false;panel.querySelector('summary').focus();}
  notice.showModal();
 };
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
 if(linkedPortfolio)label=linkedState();
 if(!catalog)label=catalogFailed?'catalogError':'catalogLoading';
 status.className='connection '+(deviceSite&&catalog?(pairing?.linked?'connected':'checking'):connection);
 status.innerHTML=`<span class="connection-dot" aria-hidden="true"></span><span>${esc(t(label))}</span><button type="button" id="retry" ${loading||catalogBusy?'disabled':''}>${esc(t('retry'))}</button>`;
 document.getElementById('retry').onclick=()=>catalogFailed?loadCatalog():deviceSite?location.reload():refreshLive();
}
function followBuilding(id){
 if(!profile(id).monitorSupported||!subscriptionPortal)return '';
 return link(subscriptionPortal+'#building='+encodeURIComponent(id),t('openSubscriptionPortal'),'button follow-building');
}
let modeFilter='', monthlyLimit=null, capOnly=false;
function costProfile(b){
 const id=b.building_id,p=profile(id);
 return {...p,id,rent_min:b.rent_min,room_types:b.rooms??p.catalogRooms};
}
function fits(b){
 if(modeFilter && watchMode(b.building_id)!==modeFilter)return false;
 if(!capOnly || monthlyLimit===null)return true;
 const cost=buildingCost(costProfile(b));
 return !!cost && cost.low<=Math.round(monthlyLimit*100);
}
function costControls(){
 const modes=[...new Set(Object.values(watchModes))];
 return `<div class="cost-controls">
 <label>${esc(t('watchFilter'))}<select id="mode-filter"><option value="">${esc(t('watchAny'))}</option>${modes.map(k=>`<option value="${k}" ${modeFilter===k?'selected':''}>${esc(t(k))}</option>`).join('')}</select></label>
 <label>${esc(t('monthlyLimit'))}<input type="number" min="0" max="100000" step="0.01" id="budget-input" value="${monthlyLimit??''}"></label>
 <label><input id="cap-only" type="checkbox" ${capOnly?'checked':''} ${monthlyLimit===null?'disabled':''}> ${esc(t('budgetOnly'))}</label>
 <small>${esc(t('budgetHint'))} ${esc(t('watchHelp'))}</small></div>`;
}
function bindCosts(update){
 const input=document.getElementById('budget-input'),box=document.getElementById('cap-only');
 if(!input)return;
 input.oninput=()=>{monthlyLimit=input.validity.valid && input.value!==''?input.valueAsNumber:null;box.disabled=monthlyLimit===null;box.checked=capOnly=monthlyLimit!==null;update();};
 box.onchange=()=>{capOnly=box.checked;update();};
 document.getElementById('mode-filter').onchange=e=>{modeFilter=e.target.value;update();};
}
function capability(id){
 const mode=watchMode(id);
 return `<span class="watch-mode ${mode}">${esc(t(mode))}</span>`;
}
function costLine(b,r){
 const p=costProfile(b),cost=r?monthlyCost(p,r):buildingCost(p);
 const state=compareCost(cost,monthlyLimit);
 const range=cost?money(cost.low/100)+(cost.high!==null&&cost.low!==cost.high?' – '+money(cost.high/100):''):'';
 const info=cost?t('budget.'+cost.kind)+' · '+range:t('budget.unclear');
 const badge=r?priceTrust(p,r):null;
 const ref=r?.rent_min==null?r?.reference_rent:null;
 return `<div class="charge-line">${esc(info)}${cost&&state?' · '+esc(t('budget.'+state)):''}
 ${badge?`<small class="price-tag ${badge}">${esc(t('trust.'+badge))} · ${esc(date(r.price_checked_at||r.rent_verified_at||r.source_checked_at))}</small>`:''}
 ${ref?`<small>${esc(t('pastRate',{date:ref.effective_from}))} · ${esc(price(ref.min,ref.max))}</small>`:''}
 ${!r&&p.closing_date?`<strong>${esc(t('closesOn',{date:p.closing_date}))}</strong>`:''}</div>`;
}
let selectedId='',sortKey='',roomFilter='',vacancyFilter='',listTop=0,atlasView=null,returnPage='#/';
const states=['openNow','noneSeen','uncertain','unlinked','expired','unwatched','reference'];
const stateFor=id=>displayState(snapshot,id,{device:deviceSite,local:deviceRow(id),connected:pairing?.linked,enabled:pairing?.enabled});
const options=(keys,current,label=t)=>keys.map(k=>`<option value="${esc(k)}" ${k===current?'selected':''}>${esc(label(k))}</option>`).join('');
const amount=v=>new Intl.NumberFormat(getLanguage(),{style:'currency',currency:'EUR',minimumFractionDigits:Number.isInteger(v)?0:2}).format(v);

function propertySignal(id,state=stateFor(id)){
 const {key,last}=state;
 const time=last?`<time datetime="${new Date(last).toISOString()}" title="${esc(date(new Date(last).toISOString()))}">${esc(t('checkAge',{time:ageLabel(last)}))}</time>`:esc(t('neverChecked'));
 if(linkedPortfolio){
  const row=deviceRow(id);
  const glyph=!row?pairing?.linked?'unwatched':'unlinked':row.status==='watchPaused'?'unwatched':key==='expired'?'expired':'pulse';
  return `<div class="signal"><strong class="${glyph}">${icon(glyph)}${esc(localLabel(id)||deviceHint(id))}</strong> ${row&&last?time:''}</div>`;
 }
 const extra=localLabel(id);
 return `<div class="signal"><strong class="${key}">${icon(key)}${esc(t(key))}</strong> ${time}</div>${extra?`<small class="local-signal">${esc(extra)}</small>`:''}`;
}
function matchesRoom(r){
 if(!roomFilter)return true;
 if(roomFilter==='privateBath')return r.private_bathroom===true;
 if(roomFilter==='furnished')return r.furnished===true;
 return (roomFilter==='studioType'?/studio/i:/apartment|appartement/i).test(r.name);
}
function preview(b){
 const id=b.building_id;
 const rooms=(profile(id).catalogRooms||[]).filter(matchesRoom);
 const state=stateFor(id);
 if(state.key==='openNow'){
  // Never pair a catalog minimum with a different room's availability.
  const offers=buildingAvailability(snapshot,id).listings;
  const rate=l=>l.rent??l.rent_min??Infinity;
  const offer=offers.sort((a,b)=>rate(a)-rate(b))[0];
  if(offer){
   const room=snapshot.roomTypes.find(r=>r.room_type_id===offer.room_type_id);
   const shownRent=Number.isFinite(rate(offer))?rate(offer):null;
   return {...b,rooms,state,offer,shownRent,costKind:'observedPrice',signal:'confirmed',
    representative:{...offer,name:room?.name,size_m2:offer.surface_area},
    mapPrice:Number.isFinite(shownRent)?amount(shownRent):''};
  }
  state.key='expired';
 }
 const priced=rooms.filter(r=>Number.isFinite(r.rent_min)&&r.price_status!=='dated_tariff');
 const useRoomRate=roomFilter||b.rent_min==null;
 const representative=(useRoomRate?priced.sort((a,b)=>a.rent_min-b.rent_min)[0]:priced.find(r=>r.rent_min===b.rent_min))??rooms[0];
 const rent=useRoomRate?representative?.rent_min:b.rent_min;
 const matched=representative?.rent_min===rent&&representative?.price_status!=='dated_tariff';
 const costKind=matched&&representative?.rent_basis==='advertised_inclusive_starting_price'?'withCosts':
   matched&&(representative?.rent_basis==='advertised_rent_excl_service_costs'||representative?.monthly_fee_min!=null)?'baseCost':'catalogPrice';
 const shownRent=useRoomRate&&!matched?null:rent;
 return {...b,rooms,representative:matched||rent==null?representative:null,shownRent,costKind,state,
  mapPrice:Number.isFinite(shownRent)&&id!=='xior-karspeldreef'?amount(shownRent):'',
  signal:clue(b)?'hint':''};
}
function roomSize(r){
 if(!r)return '';
 const f=n=>new Intl.NumberFormat(getLanguage()).format(n);
 if(Number.isFinite(r.size_m2))return f(r.size_m2)+' m²';
 if(Number.isFinite(r.size_min_m2)&&Number.isFinite(r.size_max_m2))return f(r.size_min_m2)+'–'+f(r.size_max_m2)+' m²';
 return '';
}
function card(b,index){
 const id=b.building_id,photo=photosFor(id)[0],room=b.representative;
 const roomLine=[room?.name||t('noRoom'),roomSize(room)].filter(Boolean).join(' · ');
 const priceLine=Number.isFinite(b.shownRent)?`${esc(t('rentFrom'))} <strong>${esc(amount(b.shownRent))}</strong> ${esc(t('perMonth'))} <small>${esc(t(!b.offer&&id==='xior-karspeldreef'?'trust.conflict':b.costKind))}</small>`:esc(t('noPrice'));
 return `<article class="building-card" data-building="${esc(id)}" data-selected="${selectedId===id}">
 ${photo?propertyPhoto(photo,{className:'card-photo',priority:index<3}):`<div class="art"><span>${esc(t('photoMissing'))}</span></div>`}
 <div class="card-content">
 <h3><a href="${routeFor(id)}" translate="no">${esc(b.name)}${icon('arrow')}</a></h3>
 <p class="address">${icon('place')}${esc(b.address||b.city||t('unknown'))}</p>
 <p class="room-summary">${esc(roomLine)}</p>
 <p class="price-line">${priceLine}</p>
 ${propertySignal(id,b.state)}
 ${b.offer&&(monthlyLimit!==null||roomFilter)?'<small>'+esc(t('catalogFilters'))+'</small>':''}
 ${monthlyLimit!=null&&!b.offer?costLine(b):''}
 ${followBuilding(id)}
 </div>
 ${Number.isFinite(b.latitude)&&Number.isFinite(b.longitude)?`<button type="button" class="locate-card" aria-label="${esc(t('pinIt')+' · '+b.name)}" aria-pressed="${id===selectedId}" title="${esc(t('pinIt'))}">${icon('place')}</button>`:''}
 </article>`;
}
function selectBuilding(id,fromMap=false){
 const list=document.getElementById('building-list');
 selectedId=id;
 for(const node of list.querySelectorAll('[data-building]')){
  const active=node.dataset.building===id;
  node.dataset.selected=String(active);
  node.querySelector('button.locate-card')?.setAttribute('aria-pressed',String(active));
  if(active&&fromMap){
   if(matchMedia('(max-width: 899px)').matches)setView('list');
   node.scrollIntoView({block:'nearest',behavior:'instant'});
   node.querySelector('h3 a').focus({preventScroll:true});
  }
 }
 map?.select(id,{pan:!fromMap});
}
function setView(next){
 view=next;
 document.getElementById('atlas-layout').dataset.view=view;
 document.querySelectorAll('button[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
 map?.resize();
}
function matchesBuilding(b){
 const id=b.building_id,alias=id==='campus-diemen'?t('formerCampus'):'';
 if(!deviceSite&&!includeArchived&&provider!==b.provider&&!(alias&&/canvas|ourcampus|campus diemen zuid/i.test(query))&&catalog.providers.find(p=>p.id===b.provider)?.showInPrimaryUI===false)return false;
 if(provider&&provider!==b.provider||eligibility&&b.student_only!==(eligibility==='students'))return false;
 if(vacancyFilter&&b.state.key!==vacancyFilter||roomFilter&&!b.rooms.length||!fits(b))return false;
 return [b.name,alias,b.address,b.city,providerName(b.provider)].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}
const featured=['domain-south-east','domain-diemen','se-minervahaven','xior-naritaweg','xior-karspeldreef'];
function rank(b){const i=featured.indexOf(b.building_id);return i<0?featured.length:i;}
function renderResults(reset=false){
 const filtered=buildings().map(preview).filter(matchesBuilding);
 filtered.sort((a,b)=>sortKey==='rentOrder'?(a.shownRent??Infinity)-(b.shownRent??Infinity):sortKey==='nameOrder'?a.name.localeCompare(b.name,getLanguage()):rank(a)-rank(b));
 if(!filtered.some(b=>b.building_id===selectedId))selectedId=filtered[0]?.building_id||'';
 const list=document.getElementById('building-list');
 if(reset){listTop=0;atlasView=null;}
 paintHomeViews();
 document.getElementById('result-count').textContent=t(filtered.length===1?'oneBuilding':'buildingCount',{count:filtered.length});
 list.innerHTML=filtered.length?filtered.map(b=>clue(b)).join('')+filtered.map(card).join(''):`<div class="empty-state"><h3>${esc(t('noResults'))}</h3><button type="button" id="clear-filters">${esc(t('clear'))}</button></div>`;
 if(document.body.dataset.publicSite)list.insertAdjacentHTML('beforeend',localAccess());
 list.scrollTop=listTop;
 document.getElementById('clear-filters')?.addEventListener('click',resetFilters);
 for(const node of list.querySelectorAll('[data-building]')){
  node.onclick=e=>{
   if(e.target.closest('a,summary,details'))return;
   const id=node.dataset.building;
   selectBuilding(id);
   if(e.target.closest('.locate-card'))setView('map');
  };
  node.querySelector('h3 a').onclick=()=>{selectedId=node.dataset.building;};
 }
 const active=[provider,eligibility,modeFilter,includeArchived&&!deviceSite].filter(Boolean).length;
 document.querySelector('#extra-filter-count').textContent=active?` (${active})`:'';
 try{map?.update(filtered,selectedId);}catch{mapFailure();}
}
function resetFilters(){
 query=provider=eligibility=modeFilter=roomFilter=vacancyFilter='';
 includeArchived=false;monthlyLimit=null;capOnly=false;listTop=0;atlasView=null;
 render();document.getElementById('search').focus();
}
function mapFailure(){
 const warning=document.getElementById('map-warning');
 warning.hidden=false;warning.textContent=t('mapMissing');
 const feed=document.getElementById('discovery-map');
 if(feed)feed.hidden=true;
}
function renderAtlas(){
 const control=(id,label,body)=>`<details class="popover" data-state="${id}"><summary>${label}</summary><div class="pop-card">${body}<button type="button" class="done primary">${esc(t('done'))}</button></div></details>`;
 const costs=costControls();
 main.innerHTML=`<section class="atlas-section" aria-label="${esc(t('atlas'))}">
 <div class="tools">
 <label class="search-field">${icon('search')}<input id="search" type="search" value="${esc(query)}" autocomplete="off" aria-label="${esc(t('search'))}" placeholder="${esc(t('find'))}"></label>
 ${control('budget',`<span id="budget-label">${esc(monthlyLimit==null?t('budgetLabel'):amount(monthlyLimit))}</span>`,costs)}
 <select id="room-filter" aria-label="${esc(t('roomLabel'))}"><option value="">${esc(t('roomLabel'))}</option>${options(['studioType','flatType','privateBath','furnished'],roomFilter)}</select>
 <select id="vacancy" aria-label="${esc(t('statusLabel'))}"><option value="">${esc(t('statusLabel'))}</option>${options(states,vacancyFilter,key=>t(key==='noneSeen'?'noVacancyFilter':key))}</select>
 ${control('filters',icon('filters')+esc(t('moreFilters'))+'<span id="extra-filter-count"></span>',`<label>${esc(t('provider'))}<select id="provider"><option value="">${esc(t('allProviders'))}</option>${options(catalog.providers.filter(p=>buildings().some(b=>b.provider===p.id)).map(p=>p.id),provider,providerName)}</select></label>
 <label>${esc(t('eligibility'))}<select id="eligibility"><option value="">${esc(t('allEligibility'))}</option>${options(['students','mixed'],eligibility,k=>t(k==='students'?'studentOnly':'mixed'))}</select></label>
 <label class="archive-filter" ${deviceSite?'hidden':''}><input type="checkbox" id="include-archived" ${includeArchived?'checked':''}>${esc(t('archivedProviders'))}</label>`)}
 <button id="clear-all" type="button">${esc(t('resetAll'))}</button>
 <a class="primary button" href="#/alerts">${icon('bell')}${esc(t('setAlert'))}</a>
 </div>
 <div id="atlas-layout" class="atlas-layout" data-view="${view}">
 <section class="results-column">
 <div class="results-toolbar"><div><h1 id="result-count" aria-live="polite"></h1><span hidden id="home-views"></span></div>
 <details class="popover info" data-state="status"><summary>${esc(t('catalogPrice'))} <span aria-hidden="true">ⓘ</span></summary><div class="pop-card"><p>${esc(t('catalogOnly'))}</p><p>${esc(t('mapNote'))}</p><div id="status-slot"></div><a href="#/listings">${esc(t('feedLink'))}</a></div></details>
 <label class="sort">${icon('sort')}<select id="order" aria-label="${esc(t('sortLabel'))}">${options(['defaultOrder','rentOrder','nameOrder'],sortKey)}</select></label></div>
 <div id="building-list" class="building-list"></div></section>
 <div class="view-toggle"><button data-view="list">${esc(t('list'))}</button><button data-view="map">${esc(t('map'))}</button></div>
 <section class="map-panel" aria-label="${esc(t('map'))}"><div id="atlas-map" tabindex="0" aria-label="${esc(t('map'))}"></div><p id="map-warning" class="map-warning" role="status" hidden></p></section>
 </div></section>`;
 document.getElementById('status-slot').append(connectionNode);
 document.querySelector('[data-state="filters"] .pop-card').prepend(document.getElementById('mode-filter').closest('label'));
 try{map=createAtlasMap(document.getElementById('atlas-map'),id=>selectBuilding(id,true));}catch{map=null;}
 if(!map)mapFailure();
 for(const [id,set] of [['search',v=>query=v],['provider',v=>provider=v],['eligibility',v=>eligibility=v],['room-filter',v=>roomFilter=v],['vacancy',v=>vacancyFilter=v],['order',v=>sortKey=v]]){
  document.getElementById(id).addEventListener(id==='search'?'input':'change',e=>{set(e.target.value);renderResults(true);});
 }
 bindCosts(()=>{
  document.getElementById('budget-label').textContent=monthlyLimit===null?t('budgetLabel'):amount(monthlyLimit);
  renderResults(true);
 });
 document.getElementById('include-archived').onchange=e=>{includeArchived=e.target.checked;renderResults(true);};
 document.getElementById('clear-all').onclick=resetFilters;
 document.querySelectorAll('.done').forEach(button=>button.onclick=()=>closePopover(button.closest('details')));
 document.querySelectorAll('button[data-view]').forEach(button=>button.onclick=()=>setView(button.dataset.view));
 document.getElementById('building-list').onscroll=e=>{listTop=e.target.scrollTop;};
 renderResults();setView(view);map?.restoreView(atlasView);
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
function catalogRoom(room,b){return `<article class="room-card"><h3>${esc(room.name)}</h3>${roomCheck(room)}${costLine(b,room)}<strong class="room-price">${esc(price(room.rent_min,room.rent_max))}</strong><dl>${fact('area',Number.isFinite(room.size_m2)?`${room.size_m2} m²`:Number.isFinite(room.size_min_m2)&&Number.isFinite(room.size_max_m2)?`${room.size_min_m2}–${room.size_max_m2} m²`:null)}${fact('furnished',bool(room.furnished))}${fact('privateBathroom',bool(room.private_bathroom))}${fact('privateKitchen',bool(room.private_kitchen))}${fact('capacity',room.capacity)}</dl><p class="small">${esc(t('recorded'))}: ${esc(date(room.source_checked_at))}</p>${link(room.source_url,t('source'))}</article>`;}
function listingRows(b){
 if(deviceSite)return '<p>'+esc(t('localResults'))+'</p>';
 if(!snapshot)return `<p class="empty-copy">${esc(t('disconnected'))}</p>`;
 const rows=snapshot.listings.filter(l=>l.building_id===b.building_id),rooms=new Map(snapshot.roomTypes.map(r=>[r.room_type_id,r]));
 return rows.length?rows.map(l=>`<article class="listing-row"><h3>${esc(rooms.get(l.room_type_id)?.name||l.listing_id)}</h3><span class="mini-label">${esc(t(l.entity_type))}</span><dl>${fact('rawState',t(l.availability_status+'State'))}${fact('observedAt',date(l.observed_at))}${fact('staticRent',l.rent===null?price(l.rent_min,l.rent_max):money(l.rent))}</dl>${link(l.original_listing_url,t('source'))}</article>`).join(''):`<p class="empty-copy">${esc(t('noObservations'))}</p>`;
}
let historyType='',historyDirection='newFirst';
function historyRows(id){
 const type=route().page==='history'?historyType:'';
 const direction=historyDirection==='newFirst'?1:-1;
 return (snapshot?.history||[]).filter(e=>(!id||e.building_id===id)&&(!type||e.type===type))
  .sort((a,b)=>direction*(Date.parse(b.observed_at)-Date.parse(a.observed_at)||b.sequence-a.sequence));
}
function historyHTML(id,limit=historyLimit){
 if(deviceSite)return '<p>'+esc(t('localHistory'))+'</p>';
 if(!snapshot)return `<div class="empty-state">${esc(t('historyUnavailable'))}</div>`;
 const rows=historyRows(id);
 if(!rows.length)return `<div class="empty-state">${esc(t('noHistory'))}</div>`;
 return `<p class="small">${esc(t('showing',{shown:Math.min(limit,rows.length),total:rows.length}))}</p>
 <div class="table-scroll"><table class="timeline"><caption>${esc(t('fromArchive'))}</caption>
 <thead><tr><th scope="col" aria-sort="${historyDirection==='newFirst'?'descending':'ascending'}">${esc(t('observedAt'))}</th><th scope="col">${esc(t('residence'))}</th><th scope="col">${esc(t('changeType'))}</th><th scope="col">${esc(t('source'))}</th></tr></thead>
 <tbody>${rows.slice(0,limit).map(e=>`<tr><td><time datetime="${esc(e.observed_at)}">${esc(date(e.observed_at))}</time></td>
 <td>${e.building_id?`<a href="${routeFor(e.building_id)}">${esc(buildingName(e.building_id))}</a>`:esc(t('unresolved'))}</td>
 <td><details data-state="event-${esc(e.event_id)}"><summary>${esc(t(e.type))}</summary><div class="event-values">${['before','after'].map(key=>`<div>${esc(t(key))}<pre>${esc(JSON.stringify(e[key],null,2))}</pre></div>`).join('')}</div></details></td>
 <td>${link(e.source_url,t('source'))||esc(t('unknown'))}</td></tr>`).join('')}</tbody></table></div>
 ${limit<rows.length?`<button type="button" id="load-more">${esc(t('more'))}</button>`:''}`;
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
 main.innerHTML=`<div class="detail-wrap"><a class="back-link" href="${returnPage}">← ${esc(t('back'))}</a><header class="building-heading"><div><p class="eyebrow">${esc(providerName(b.provider))}</p><h1>${esc(b.name)}</h1>${id==='campus-diemen'?'<p>'+esc(t('formerCampus'))+'</p>':''}<p>${esc(value(b.address))}</p>${capability(id)}${costLine(b)}${propertySignal(id)}<p class="availability">${esc(availability(b))}</p>${checkTimes(b.building_id)}</div><div class="official-actions">${link(info?.application.url??b.application_url,t('application'),'button primary')}${link(info?.website.url??b.source_url,t('official'),'button')}</div></header>
 ${photosFor(id).length?`<div class="detail-photos">${photosFor(id).map(photo=>propertyPhoto(photo)).join('')}</div>`:''}
 <nav class="detail-nav" aria-label="${esc(t('detail'))}">${[['about','overview'],['apply','apply'],['rooms','rooms'],['monitor','monitoring'],['history','history'],['sources','sources']].map(([anchor,title])=>`<a href="#${anchor}" data-section="${anchor}">${esc(t(title))}</a>`).join('')}</nav>
 <div class="detail-grid"><div class="detail-content">
 ${['xior-karspeldreef','xior-naritaweg'].includes(id)?`<p class="notice">${esc(t('datedXiorEvidence'))} ${link(info?.website?.url,t('source'))}</p>`:''}
 ${section('about','overview',`<dl class="facts-grid">${fact('staticRent',price(b.rent_min,b.rent_max))}${fact('eligibility',b.student_only===true?t('studentOnly'):b.student_only===false?t('mixed'):t('unknown'))}${fact('recorded',date(p.source_checked_at))}${fact('archive',p.status?t(p.status):null)}</dl><p class="small">${esc(t('rentNote'))}</p>${b.latitude===null?`<p>${esc(t('locationMissing'))}</p>`:''}`)}
 ${section('apply','apply',info?`${applicationGuidance(info)}<p><a class="button" href="#/application/${encodeURIComponent(id)}">${esc(t('assistantTitle'))}</a></p>`:`<h3>${esc(t('eligibility'))}</h3><p class="source-text">${esc(id==='campus-diemen'?t('canvasEligibility'):value(p.eligibility_summary||b.eligibility))}</p>${link(b.eligibility_source,t('source'))}<h3>${esc(t('allocation'))}</h3><p class="source-text">${esc(p.allocation_mode?t(p.allocation_mode):t('allocationMissing'))}</p>${link(p.allocation_source_url,t('source'))}<p>${esc(t('applyNote'))}</p>${link(b.application_url,t('application'),'button primary')}<p class="small">${esc(t('sourceText'))}</p>`)}
 ${section('rooms','rooms',`<h3>${esc(t('catalogRooms'))}</h3><p>${esc(t('catalogNote'))}</p><div class="room-grid">${p.catalogRooms?.length?p.catalogRooms.map(room=>catalogRoom(room,b)).join(''):`<p class="empty-copy">${esc(t('noRooms'))}</p>`}</div><h3>${esc(t('serviceCosts'))}</h3><p>${esc(id==='xior-karspeldreef'?t('trust.conflict'):price(p.service_cost_min,p.service_cost_max))}</p>${p.service_cost_note?`<p class="source-text">${esc(p.service_cost_note)}</p>`:''}${link(p.housing_source_url,t('source'))}${deviceSite?'':`<h3>${esc(t('liveRooms'))}</h3><p>${esc(value(snapshot?.roomTypes.filter(r=>r.building_id===id).map(r=>r.name).join(' · ')))}</p>`}`)}
 ${section('monitor','monitoring',`<p>${esc(t('monitorIntro'))}</p>${followBuilding(id)}${samplePanel(id)}${monitorCards(b)}<h3>${esc(t('observations'))}</h3>${listingRows(b)}`)}
 ${section('history','history',`<p>${esc(t('historyIntro'))}</p><div id="history-results">${historyHTML(id)}</div>`)}
 ${section('sources','sources',`<p>${esc(t('sourceText'))}</p><dl>${fact('recorded',date(p.source_checked_at))}${fact('rentChecked',date(p.rent_verified_at))}</dl><div class="source-links">${link(b.source_url,t('official'))}${link(b.eligibility_source,t('eligibility'))}${link(p.rent_source,t('staticRent'))}${link(p.allocation_source_url,t('allocation'))}</div>`)}
 </div><aside class="detail-aside"><h2>${esc(t('map'))}</h2><div id="detail-map" class="detail-map" aria-label="${esc(t('map'))}"></div><p id="map-warning" class="map-warning" hidden></p><p>${esc(t(b.latitude===null?'locationMissing':'mapNote'))}</p><p class="small source-text">${esc(p.location_note||'')}</p></aside></div></div>`;
 document.querySelectorAll('[data-section]').forEach(a=>a.onclick=e=>{e.preventDefault();const section=document.getElementById(a.dataset.section);section.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});section.tabIndex=-1;section.focus({preventScroll:true});});
 if(b.latitude!==null){try{map=createAtlasMap(document.getElementById('detail-map'),()=>{});map?.update([b],id);if(!map)mapFailure();}catch{map=null;mapFailure();}}else document.getElementById('detail-map').hidden=true;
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
 if(linkedPortfolio)return `<section class="local-access${pairing?.linked?' paired':''}"><div><h2>${esc(t(linkedState()))}</h2><p>${esc(t(pairing?.enabled?'checkHelp':'localReadOnly'))}</p></div></section>`;
 if(portfolio)return '<p class="local-access">'+esc(t('portfolioOnly'))+'</p>';
 if(legacyPage)return samplePanel();
 if(extensionPage)return `<p class="local-access"><a class="button" href="dashboard.html#monitor">${esc(t('localManage'))}</a></p>${localNotices()}`;
 if(!document.body.dataset.publicSite)return '';
 if(pairing){
  const label=!pairing.linked?'watchReady':pairing.enabled?'watchEnabled':'watchIdle';
  return `<section class="local-access paired"><div><h2>✓ ${esc(t(label))}</h2>
  <p>${esc(t(pairing.linked?'checkHelp':'watchPrompt'))}</p>
  <a class="button primary" href="#/monitoring">${esc(t('monitoring'))} →</a></div></section>`;
 }
 return `<section class="local-access setup"><div>
 <strong class="setup-state" role="status">${esc(t('installMissing'))}</strong>
 <h2>${esc(t(downloaded?'installNext':'watchPackage'))}</h2><p>${esc(t('installLead'))} · v1.5.7</p>
 <a id="get-extension" class="button ${downloaded?'':'primary'}" href="website/ahi-extension.zip" download="AHI-1.5.7.zip">↓ ${esc(t(downloaded?'installAgain':'downloadLocal'))}</a>
 <ol><li>${esc(t('installZip'))}</li>
 <li>${esc(t('watchOpen'))}<br><code>chrome://extensions</code> <button type="button" id="copy-address">${esc(t('watchCopy'))}</button><br>${esc(t('loadStep'))}</li>
 <li>${esc(t('watchGuide'))}</li></ol>
 <button id="reconnect-tab" type="button">${esc(t('installDetect'))}</button>
 <details data-state="local-install"><summary>${esc(t('setupSteps'))}</summary>
 <p>${esc(t('checkHelp'))}</p><p>${esc(t('localPrivacy'))}</p></details></div></section>`;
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
 ${deviceSite?costControls():''}<div class="discovery-layout" data-map="${discoveryMap}"><section id="discovery-results" aria-live="polite"></section>
 ${discoveryMap?'<div id="discovery-map" role="region" aria-label="'+esc(t('map'))+'"></div><p id="map-warning" class="map-warning" hidden></p>':''}</div>`;
 document.getElementById('discovery-map-toggle').onclick=()=>{discoveryMap=!discoveryMap;renderPreservingView();};
 if(discoveryMap)try{map=createAtlasMap(document.getElementById('discovery-map'),id=>{location.hash=routeFor(id);});}catch{map=null;}
 if(discoveryMap&&!map)mapFailure();
 const updateMap=items=>{
  try{map?.update(items);}catch{mapFailure();}
 };
 const update=()=>{
  if(document.body.dataset.publicSite&&(!snapshot||!rows.length&&!listingState)){
   const matches=buildings().filter(fits).filter(b=>(!listingProvider||b.provider===listingProvider)&&
    [b.name,b.address,providerName(b.provider),b.building_id==='campus-diemen'?t('formerCampus'):''].join(' ').toLocaleLowerCase().includes(listingSearch.trim().toLocaleLowerCase()));
   const hint=matches.map(clue).join('');
   document.getElementById('listing-state').disabled=!snapshot;
   updateMap(matches.map(b=>({...b,signal:clue(b)?'hint':''})));
   document.getElementById('discovery-results').innerHTML=`${hint||`<div class="empty-state"><p>${esc(t(deviceSite?'localResults':'listingEmpty'))}</p></div>`}
    <h2>${esc(t('buildingsNav'))} · ${esc(t('results',{count:matches.length}))}</h2>
    <div class="directory">${matches.map(b=>`<a href="${routeFor(b.building_id)}"><strong>${esc(b.name)}</strong><span>${esc(b.address||providerName(b.provider))}</span>${capability(b.building_id)}${costLine(b)}<small>${esc(availability(b))}</small>${checkTimes(b.building_id)}</a>`).join('')||esc(t('noResults'))}</div>`;
   return;
  }
  const filtered=rows.filter(({l,status,name,room})=>(!listingProvider||l.provider===listingProvider)&&(!listingState||status===listingState)&&
   [name,room,l.unit_id,providerName(l.provider)].join(' ').toLocaleLowerCase().includes(listingSearch.trim().toLocaleLowerCase()));
  const matchingBuildings=new Set(filtered.map(row=>row.l.building_id));
  const hint=buildings().find(b=>clue(b)&&!listingState&&(!listingProvider||listingProvider===b.provider)&&[b.name,b.address,providerName(b.provider)].join(' ').toLowerCase().includes(listingSearch.trim().toLowerCase()));
  if(hint)matchingBuildings.add(hint.building_id);
  const verified=new Set(filtered.filter(r=>r.status==='confirmedListing').map(r=>r.l.building_id));
  updateMap(buildings().filter(b=>matchingBuildings.has(b.building_id)).map(b=>({...b,signal:verified.has(b.building_id)?'confirmed':hint===b?'hint':''})));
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
 bindCosts(update);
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
function renderMonitoring(){main.innerHTML=`<section class="page-heading"><p class="eyebrow">Amsterdam Housing Intelligence</p><h1>${esc(t('monitoring'))}</h1><p>${esc(t('monitorIntro'))}</p><p><a class="button" href="#/listings">${esc(t('feedLink'))}</a> <a href="#/alerts">${esc(t(deviceSite?'navAlerts':'emailAlertsDetails'))}</a></p></section>${localAccess()}${deviceSite||extensionPage||legacyPage?'':coverage()+clue(buildings().find(b=>b.building_id==='se-minervahaven'))+'<details data-state="runtime"><summary>'+esc(t('techInfo'))+'</summary>'+runtimeEvidence()+'</details>'}<div class="monitor-grid">${buildings().filter(b=>deviceSite?supported(b.building_id):localStatus?.enabled?snapshot?.monitorStatus.some(m=>m.building_id===b.building_id&&localStatus.rows.some(r=>r.id===m.monitor_id)):profile(b.building_id).monitorSupported||snapshot?.monitorStatus.some(m=>m.building_id===b.building_id)).map(b=>`<section class="monitor-building"><h2><a href="${routeFor(b.building_id)}">${esc(b.name)}</a></h2>${capability(b.building_id)}${propertySignal(b.building_id)}${costLine(b)}<p class="availability">${esc(availability(b))}</p>${checkTimes(b.building_id)}${monitorCards(b)}</section>`).join('')}</div>`;}
function renderHistory(){
 if(deviceSite){
  main.innerHTML='<section class="page-heading"><h1>'+esc(t('history'))+'</h1><p>'+esc(t('localHistory'))+'</p></section>'+localAccess();
  return;
 }
 const types=[...new Set(snapshot?.history.map(e=>e.type)??[])];
 if(!types.includes(historyType))historyType='';
 main.innerHTML=`<section class="page-heading"><h1>${esc(t('history'))}</h1><p>${esc(t('historyIntro'))}</p>
 <div class="history-filters">
 <label>${esc(t('residence'))}<select id="history-building"><option value="">${esc(t('allBuildings'))}</option>${options(buildings().map(b=>b.building_id),historyBuilding,buildingName)}</select></label>
 <label>${esc(t('changeType'))}<select id="history-type"><option value="">${esc(t('changes'))}</option>${options(types,historyType)}</select></label>
 <label>${esc(t('sortLabel'))}<select id="history-sort">${options(['newFirst','oldFirst'],historyDirection)}</select></label>
 <button id="export-history" type="button">${esc(t('exportJson'))}</button>
 </div>${document.body.dataset.publicSite?'':`<a href="history.html">${esc(t('localExport'))}</a>`}</section>
 <section class="history-page" id="history-results"></section>`;
 const download=document.getElementById('export-history');
 const update=(reset=true)=>{
  if(reset)historyLimit=30;
  download.disabled=!historyRows(historyBuilding).length;
  document.getElementById('history-results').innerHTML=historyHTML(historyBuilding);
  wireHistory(historyBuilding);
 };
 document.getElementById('history-building').onchange=e=>{historyBuilding=e.target.value;update();};
 document.getElementById('history-type').onchange=e=>{historyType=e.target.value;update();};
 document.getElementById('history-sort').onchange=e=>{historyDirection=e.target.value;update();};
 download.onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(historyRows(historyBuilding),null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='ahi-history.json';anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
 };
 update(false);
}
function renderAlerts(){
 const localConsole=!document.body.dataset.publicSite;
 const channel=(name,label,copy,action='')=>`<section><h2>${esc(name)}</h2><strong>${esc(t(label))}</strong><p>${esc(t(copy))}</p>${action}</section>`;
 main.innerHTML=`<section class="page-heading"><h1>${esc(t('navAlerts'))}</h1><p>${esc(t(deviceSite?'deviceAlerts':localConsole?'alertsHelp':subscriptionPortal?'publicAlertsPortalHelp':'publicAlertsUnavailable'))}</p></section>
 <div class="channels">
 ${channel(t('notifications'),'localSettings','channelScope',`<a href="${localConsole?'dashboard.html#alerts':'#/monitoring'}">${esc(t('navMonitor'))}</a>`)}
 ${channel(t('mailLabel'),subscriptionPortal?'portalReady':localConsole?'mailPending':'unconfirmedMail','mailScope',subscriptionPortal?link(subscriptionPortal,t('openSubscriptionPortal'),'button'):localConsole?`<a href="dashboard.html#alerts">${esc(t('navAlerts'))}</a>`:'')}
 ${channel('WhatsApp','inactiveChannel','notConnectedChannel')}
 </div>${deviceSite?localAccess():''}`;
}
function closePopover(panel){
 panel.open=false;
 panel.querySelector('summary').focus();
}
document.addEventListener('keydown',event=>{
 const open=document.querySelector('.popover[open]');
 if(open&&event.key==='Escape')closePopover(open);
});
document.getElementById('navigation').addEventListener('click',e=>{
 const menu=e.target.closest('.menu a')?.closest('details');
 if(menu)menu.open=false;
});
for(const event of ['click','focusin'])document.addEventListener(event,e=>{
 for(const panel of document.querySelectorAll('.popover[open]'))if(!panel.contains(e.target))panel.open=false;
});
const connectionNode=document.getElementById('connection');

function render(){
 const {page:target}=route();
 if(document.getElementById('building-list')&&!['atlas','explore','map'].includes(target)){
  atlasView=map?.getView();
  listTop=document.getElementById('building-list').scrollTop;
 }
 if(['atlas','explore','map','listings'].includes(target))returnPage=target==='explore'?'#/':'#/'+target;
 main.before(connectionNode);
 document.body.classList.toggle('exploring',!!catalog&&['atlas','explore','map'].includes(target));
 map?.destroy();map=null;navigation();document.title='Amsterdam Housing Intelligence';
 if(!catalog){main.innerHTML=`<section class="page-heading"><h1>${esc(t(catalogFailed?'catalogError':'catalogLoading'))}</h1>${catalogFailed?`<button id="catalog-retry">${esc(t('retry'))}</button>`:''}</section>`;const retry=document.getElementById('catalog-retry');if(retry)retry.onclick=loadCatalog;return;}
 const {page,id}=route();if(page!=='application')assistant.leave();if(page==='application')assistant.render(catalog,id,assistantAvailability);else if(page==='buildings')renderBuilding(id);else if(page==='monitoring')renderMonitoring();else if(page==='history')renderHistory();else if(page==='alerts')renderAlerts();else if(page==='listings')renderDiscovery();else renderAtlas();
}
async function loadCatalog(){if(catalogBusy)return;catalogBusy=true;catalogFailed=false;render();try{catalog=await client.readCatalog();}catch{catalogFailed=true;}finally{catalogBusy=false;}render();}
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
 for(const row of snapshot.listings){
  const ttl=snapshot.monitorStatus.find(m=>m.monitor_id===row.monitor_id)?.freshness_threshold_ms;
  const end=Date.parse(row.observed_at)+ttl+1;
  if(end>now)deadlines.push(end);
 }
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
  try{sessionStorage.setItem('ahi-download','1.5.7');}catch{}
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
document.getElementById('language').onchange=e=>{setLanguage(e.target.value);if(route().page==='application')render();else renderPreservingView();};
function checkReturn(event){
 if(document.hidden)return;
 // A newly installed content script needs a new document. Only reload once
 // after a user-initiated download, never while editing a form or filters.
 if(returnAfter&&!pairing&&Date.now()-returnAfter>5000&&Date.now()-returnAfter<900000&&
    ['explore','listings','monitoring'].includes(route().page)&&!query&&!provider&&!monthlyLimit&&!listingSearch&&!listingProvider&&!listingState){
  returnAfter=0;location.reload();return;
 }
 if(event.type==='visibilitychange')refreshLive();
}
document.addEventListener('visibilitychange',checkReturn);
window.addEventListener('focus',checkReturn);
// Re-evaluate freshness even without a successful refresh; read-only, never starts monitoring.
setInterval(()=>{if(!deviceSite&&!document.hidden)refreshLive();},60000);
await loadCatalog();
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
 else if(catalog&&document.getElementById('building-list'))renderPreservingView();
}).catch(()=>{}); // Missing or invalid portal configuration stays closed.
refreshLive();
