import {chooser,issueLabel} from './monitoring/chooser.js';
import {localPage,localMonitor,connectLocalMonitor} from './local-bridge.js';
import {TARGETS,officialLink} from './providers/registry.js';
import {monitorSnapshot} from './monitoring/status.js';
import {initI18n,t,time} from './i18n/index.js';
const $=id=>document.getElementById(id);let state=null,initialized=false,pending=false;
const connected=()=>!!globalThis.chrome?.runtime?.id||localPage();
function el(tag,text,className){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(className)n.className=className;return n;}
function link(text,url){const n=el('a',text);n.href=url;n.target='_blank';n.rel='noopener noreferrer';return n;}
async function send(message){if(!connected())throw Error(t('preview'));const result=localPage()?await localMonitor(message.type,message.site):await chrome.runtime.sendMessage(message);if(result?.error)throw Error(result.error);return result;}
function error(e){$('error').hidden=false;$('error').textContent=String(e.message || e);}
async function act(message){
 if(pending)return;
 pending=true;
 $('feedback').textContent='';
 $('monitor').setAttribute('aria-busy','true');
 try{
  await send(message);
  if(message.type==='settings')$('feedback').textContent=t('settingsSaved');
  await refresh();
 }catch(e){error(e);}
 finally{pending=false;$('monitor').removeAttribute('aria-busy');}
}
let focusControls;
async function loadFocus(){
 const snapshot=await send({type:'housing-data-v0'});
 const controls={};
 for(const target of Object.values(TARGETS).filter(t=>t.active||t.localOnly)){
   const saved=state.settings.focus?.[target.id];
   const box=el('details'),summary=el('summary',target.name);
   const enabled=el('input');enabled.type='checkbox';enabled.checked=saved?.enabled!==false;
   enabled.setAttribute('aria-label',target.name);summary.prepend(enabled);box.append(summary);
   const rooms=new Map((saved?.rooms||[]).map(id=>[id,id]));
   for(const r of snapshot.roomTypes)if(r.building_id===target.building_id)rooms.set(r.room_type_id,r.name);
   const inputs=[];
   for(const [id,name] of rooms){
     const label=el('label',name),input=el('input');input.type='checkbox';input.value=id;
     input.checked=!!saved?.rooms.includes(id);label.prepend(input);box.append(label);inputs.push(input);
   }
   controls[target.id]={enabled,inputs};$('focus').append(box);
 }
 focusControls=controls;$('focus').hidden=false;
}
function readFocus(){
 if(!focusControls)return undefined;
 return Object.fromEntries(Object.entries(focusControls).map(([key,{enabled,inputs}])=>
   [key,{enabled:enabled.checked,rooms:inputs.filter(i=>i.checked).map(i=>i.value)}]));
}
const selection=localPage()?null:chooser($('choices'));
function render(){
 if(selection&&state){$('selection').hidden=false;document.querySelector('#selection > small').textContent=t(state.enabled?'pauseToEdit':'firstStep');selection.update(state.settings.targetIds,state.enabled);}
 const viewState=selection&&state&&!state.enabled?{...state,settings:{...state.settings,targetIds:selection.ids()}}:state;
 const s=monitorSnapshot(viewState);$('running').textContent=t(s.status);$('running').dataset.state=s.status;
 $('summary').textContent=`${t('configuredProviders')}: ${s.providerCount} · ${t('targets')}: ${s.rows.length} · ${t('lastCheck')}: ${time(s.lastCheck)}`;
 $('connection').textContent=state?'':t('preview');
 $('selection').hidden=!selection||!state;
 $('interval').disabled=$('sound').disabled=$('focus').disabled=!state||localPage();
 $('start').disabled=!state||state.enabled;$('stop').disabled=!state||!state.enabled;$('test').disabled=!state||localPage();$('save').disabled=!state||localPage();$('clear-profile').disabled=!state||localPage();
 if(state&&!initialized){$('interval').value=state.settings.interval;$('sound').checked=state.settings.sound;initialized=true;if(!localPage())loadFocus().catch(error);}
 $('latest-detection').textContent=s.latestDetection?`${t('latest')}: ${time(s.latestDetection.at)}`:'';
 $('latest').replaceChildren(...(s.available.length?s.available.map(p=>{const row=el('p',`${p.property} · ${p.name} · ${t('available')} · `);row.append(link(t('apply'),officialLink(p.bookingUrl,p.target)||TARGETS[p.target].applicationUrl));return row;}):[el('p',t(s.status==='RUNNING'?'none':'monitorUnknown'))]));
 const openCards=new Set([...$('cards').querySelectorAll('details[open]')].map(d=>d.dataset.monitor));
 $('cards').replaceChildren(...s.rows.map(r=>{const card=el('article',null,'card');card.append(el('h3',r.name),el('p',t(r.status),'state '+r.status),el('p',`${t('lastCheck')}: ${time(r.lastCheck)}`,'meta'),el('p',`${t('lastSuccess')}: ${time(r.lastSuccess)}`,'meta'));
 for(const hint of r.hints)card.append(link(t('reviewOpening')+' · '+hint.name,hint.url));
 if(r.pageOnly)card.append(el('p',t(r.pageSignal==='noticeOnly'?'pageOnly':r.pageSignal||'pageOnly'),'important'));
 if(r.paused||r.errorType)card.append(el('p',issueLabel(r.errorType,r.restriction),'important'));
 if(TARGETS[r.id]?.status==='experimental')card.append(el('p',t('experimental'),'important'));
 if(r.detail){
  const diagnostics=el('details');
  diagnostics.dataset.monitor=r.id;
  diagnostics.open=openCards.has(r.id);
  diagnostics.append(el('summary',t('system')),el('p',r.detail,'meta'));
  card.append(diagnostics);
 }
 for(const p of r.plans){const row=el('p',`${p.name} · ${r.status==='healthy'?t(TARGETS[r.id]?.status==='experimental'?'experimentShort':p.status):t('stale')} · ${p.rent || t('unknown')}`);card.append(row);}
 const official=link(t('siteLink'),r.applicationUrl);
 if(!localPage()&&r.provider==='xior'&&r.paused&&r.errorType==='verification'){
  official.onclick=event=>{event.preventDefault();return act({type:'open-site',site:r.id,monitor:true});};
 }
 card.append(official);const retry=el('button',t('checkAgain'));retry.disabled=!state?.enabled;retry.onclick=()=>act({type:'resume',site:r.id});card.append(retry);return card;}));
 $('pending').replaceChildren(...Object.values(TARGETS).filter(r=>r.showInPrimaryUI&&!r.active&&!r.localOnly).map(r=>el('p',`${r.name} · ${t(r.status)}`)));
 $('events').replaceChildren(...((state?.events || []).length?state.events.map(e=>el('p',`${time(e.at)} · ${e.message}`)):[el('p',t('noEvents'))]));
 $('browser-status').textContent=t('browser')+' · '+(!state?t('disconnected'):state.noticeError?t('degraded'):t('unknown'));
 if(state&&!localPage())chrome.notifications?.getPermissionLevel().then(level=>{$('browser-status').textContent=t('browser')+' · '+t(level==='granted'?'enabled':'disabled')+(state.enabled?'':' · '+t('stopped'));}).catch(error);
}
async function refresh(){if(!connected()){state=null;render();return;}try{state=await send({type:'get-state'});$('error').hidden=!state.noticeError;$('error').textContent=state.noticeError || '';render();}catch(e){state=null;render();if(!localPage())error(e);}}
if(selection)$('choices').onchange=()=>{if($('error').textContent===t('chooseFirst'))$('error').hidden=true;render();};
initI18n();globalThis.addEventListener('languagechange',render);
$('start').onclick=()=>{
  if(selection&&!selection.ids().length)return error(Error(t('chooseFirst')));
  return act({type:'start',targetIds:selection?.ids()});
 };$('stop').onclick=()=>act({type:'stop'});$('test').onclick=()=>act({type:'test'});
$('settings').onsubmit=e=>{e.preventDefault();act({type:'settings',value:{focus:readFocus(),interval:Number($('interval').value),sound:$('sound').checked,campusMode:state?.settings.campusMode || 'single'}});};
$('clear-profile').onclick=()=>{if(confirm(t('confirmClear')))act({type:'clear-profile'});};
function markSection(){
 const alerts=location.hash==='#alerts';
 for(const a of document.querySelectorAll('.product-nav a')){
  if(a.dataset.i18n===(alerts?'navAlerts':'navMonitor'))a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
 }
}
markSection();addEventListener('hashchange',markSection);
$('settings').oninput=()=>{$('feedback').textContent='';};
if(localPage()){
 render();
 try{await connectLocalMonitor();}catch{ /* The preview remains usable without a local extension. */ }
}
await refresh();setInterval(refresh,5000);
