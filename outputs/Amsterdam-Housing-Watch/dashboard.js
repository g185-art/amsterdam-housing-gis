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
async function act(message){if(pending)return;pending=true;try{await send(message);await refresh();}catch(e){error(e);}finally{pending=false;}}
function render(){
 const s=monitorSnapshot(state);$('running').textContent=t(s.status);$('running').dataset.state=s.status;
 $('summary').textContent=`${t('configuredProviders')}: ${s.providerCount} · ${t('targets')}: ${s.rows.length} · ${t('lastCheck')}: ${time(s.lastCheck)}`;
 $('connection').textContent=state?'':t('preview');$('start').disabled=!state||state.enabled;$('stop').disabled=!state||!state.enabled;$('test').disabled=!state||localPage();$('save').disabled=!state||localPage();$('clear-profile').disabled=!state||localPage();
 if(state&&!initialized){$('interval').value=state.settings.interval;$('sound').checked=state.settings.sound;initialized=true;}
 $('latest-detection').textContent=s.latestDetection?`${t('latest')}: ${time(s.latestDetection.at)}`:'';
 $('latest').replaceChildren(...(s.available.length?s.available.map(p=>{const row=el('p',`${p.property} · ${p.name} · ${t('available')} · `);row.append(link(t('apply'),officialLink(p.bookingUrl,p.target)||TARGETS[p.target].applicationUrl));return row;}):[el('p',t('none'))]));
 $('cards').replaceChildren(...s.rows.map(r=>{const card=el('article',null,'card');card.append(el('h2',r.name),el('p',t(r.status),'meta'),el('p',`${t('lastCheck')}: ${time(r.lastCheck)}`,'meta'),el('p',`${t('lastSuccess')}: ${time(r.lastSuccess)}`,'meta'));
 if(TARGETS[r.id].status==='experimental')card.append(el('p',t('experimental'),'important'));
 for(const p of r.plans){const row=el('p',`${p.name} · ${r.status==='healthy'?t(p.status):t('stale')} · ${p.rent || t('unknown')}`);card.append(row);}
 card.append(link(t('open'),r.applicationUrl));const retry=el('button',t('retry'));retry.disabled=!state;retry.onclick=()=>act({type:'resume',site:r.id});card.append(retry);return card;}));
 $('pending').replaceChildren(...Object.values(TARGETS).filter(r=>r.showInPrimaryUI&&!r.active).map(r=>el('p',`${r.name} · ${t(r.status)}`)));
 $('events').replaceChildren(...((state?.events || []).length?state.events.map(e=>el('p',`${time(e.at)} · ${e.message}`)):[el('p',t('noEvents'))]));
 $('browser-status').textContent=t('browser')+' · '+(!state?t('disconnected'):state.noticeError?t('degraded'):t('unknown'));
 if(state&&!localPage())chrome.notifications?.getPermissionLevel().then(level=>{$('browser-status').textContent=t('browser')+' · '+t(level==='granted'?'enabled':'disabled')+(state.enabled?'':' · '+t('stopped'));}).catch(error);
}
async function refresh(){if(!connected()){state=null;render();return;}try{state=await send({type:'get-state'});$('error').hidden=!state.noticeError;$('error').textContent=state.noticeError || '';render();}catch(e){state=null;render();error(e);}}
initI18n();globalThis.addEventListener('languagechange',render);
$('start').onclick=()=>act({type:'start'});$('stop').onclick=()=>act({type:'stop'});$('test').onclick=()=>act({type:'test'});
$('settings').onsubmit=e=>{e.preventDefault();act({type:'settings',value:{interval:Number($('interval').value),sound:$('sound').checked,campusMode:state?.settings.campusMode || 'single'}});};
$('clear-profile').onclick=()=>{if(confirm(t('confirmClear')))act({type:'clear-profile'});};
if(localPage())try{await connectLocalMonitor();}catch(e){error(e);}
await refresh();setInterval(refresh,5000);
