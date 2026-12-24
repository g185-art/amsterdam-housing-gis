import {initI18n,t,time,getLanguage} from './i18n/index.js';
import {TARGETS} from './providers/registry.js';
import {SITES,ACTIVE_SITES,selectedIds} from './config.js';
initI18n();
const $=id=>document.getElementById(id);
const fmt=time;
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text ?? '';return e;};
const labels=()=>({ROOM_TYPE_DISCOVERED:t('ui.97'),SOURCE_ENTRY_MISSING:t('ui.98'),NEW_LISTING:t('ui.99'),LISTING_REMOVED:t('ui.100'),PRICE_CHANGED:t('ui.101'),AVAILABILITY_DATE_CHANGED:t('ui.102'),LISTING_RETURNED:t('ui.103')});
async function send(message) {if(!globalThis.chrome?.runtime?.sendMessage)throw Error(t('preview'));const result=await chrome.runtime.sendMessage(message);if(result?.error)throw Error(result.error);return result;}
function error(e) {$('error').hidden=false;$('error').textContent=String(e.message || e);}
export function renderHistory(history,state,provider) {
 const health=state.sites[provider] || {}, threshold=Math.max(180000,state.settings.interval*2500);
 const fresh=TARGETS[provider]?.status!=='experimental' && !!ACTIVE_SITES[provider] && selectedIds(state).includes(provider) && state.enabled && !health.errorType && !health.historyError && !health.failures && !health.paused && health.lastGood && health.lastGood>=(health.sessionStart||0) && Date.now()>=health.lastGood && Date.now()-health.lastGood<=threshold;
 $('history-status').textContent=`${SITES[provider].name} ${TARGETS[provider]?.status==='experimental'?t('experimentShort'):''}：${fresh?t('ui.55'):t('ui.104')} · ${t('historySummary',{start:fmt(history.started_at),sample:fmt(history.last_observed_at)})}`;
 $('error').hidden=!health.historyError;$('error').textContent=health.historyError || '';
 const query=($('history-search').value||'').trim().toLocaleLowerCase();
 const sort=$('sort').value;
 const records=Object.values(history.listings)
  .filter(({listing})=>!query||[listing.room_type,listing.building].join(' ').toLocaleLowerCase().includes(query))
  .sort(({listing:a},{listing:b})=>sort==='room'?String(a.room_type).localeCompare(String(b.room_type),getLanguage()):
    (sort==='oldest'?1:-1)*String(a.last_seen||'').localeCompare(String(b.last_seen||'')));
 $('listings').replaceChildren(...records.map(record=>{
  const l=record.listing,tr=node('tr'),age=Date.now()-Date.parse(l.last_seen);
  const status={available:t('ui.105'),unavailable:t('ui.106'),unknown:t('ui.107')}[l.availability_status] || t('ui.107');
  const stale=!fresh || !Number.isFinite(age) || age<0 || age>threshold || !!record.uncertain_since;
  tr.append(node('td',(SITES[l.monitor_id || l.provider]?.name || l.provider)+' / '+l.building),node('td',l.room_type),node('td',l.rent_raw || '—'),node('td',l.available_date || '—'),node('td',(stale?t('stale')+' · ':'')+status),node('td',fmt(l.first_seen)+' / '+fmt(l.last_seen)));
  tr.children[4].className=stale?'stale':l.availability_status;
  const cell=node('td'),details=node('details'),summary=node('summary',t('periodCount',{versions:record.versions.length,episodes:record.episodes.length}));
  details.append(summary);
  for(const episode of record.episodes) details.append(node('p',`${fmt(episode.opened_at)} → ${episode.closed_at?fmt(episode.closed_at):t('ui.109')}${episode.has_observation_gap?' · '+t('gap'):''}`));
  for(const v of record.versions.slice(-10)) details.append(node('p',`${fmt(v.first_at)} — ${fmt(v.last_at)} · ${v.values.rent_raw || t('ui.110')} · ${t(v.values.availability_status||'unknown')}`));
  if(record.versions.length>10)details.append(node('p',t('ui.111')));
  cell.append(details);tr.append(cell);return tr;
 }));
 if(!records.length){const tr=node('tr'),td=node('td',t(query?'historyNoMatch':'ui.112'));td.colSpan=7;tr.append(td);$('listings').append(tr);}
 // This panel is for confirmed availability detections. Catalog discovery,
 // missing-source, price, and metadata events are not a newly available home.
 const availabilityEvents=history.events.filter(e=>['NEW_LISTING','LISTING_RETURNED','LISTING_REMOVED'].includes(e.type));
 $('history-events').replaceChildren(...availabilityEvents.slice(-100).reverse().map(e=>{const row=node('div');row.className='event';row.append(node('time',fmt(e.observed_at)),node('span',`${labels()[e.type] || e.type} · ${history.listings[e.listing_id]?.listing.room_type || e.listing_id}`));return row;}));
 if(!availabilityEvents.length)$('history-events').append(node('p',t('ui.113')));
}
let requestId=0,current;
function reapply(){
 if(current)renderHistory(...current);
}
$('history-search').oninput=reapply;
$('sort').onchange=reapply;
if(!globalThis.chrome?.runtime?.sendMessage){
 for(const id of ['sort','provider','history-search','refresh','export'])$(id).disabled=true;
}
async function refresh() {
 const id=++requestId,site=$('provider').value;
 current=null;
 $('listings').replaceChildren();$('history-events').replaceChildren();
 $('history-status').textContent=t('readingHistory');
 try {
 const [history,state]=await Promise.all([send({type:'get-history',site}),send({type:'get-state'})]);
 if(id===requestId){current=[history,state,site];reapply();}
 }catch(e){if(id===requestId){$('history-status').textContent='';error(e);}}
}
for(const [id,p] of Object.entries(SITES)){const option=node('option',p.name+(ACTIVE_SITES[id]?'':t('ui.114')));option.value=id;$('provider').append(option);}
$('refresh').onclick=()=>refresh().catch(error);$('provider').onchange=()=>refresh().catch(error);
$('export').onclick=async()=>{
 try{const site=$('provider').value,history=await send({type:'get-history',site,export:true});
 const url=URL.createObjectURL(new Blob([JSON.stringify(history,null,2)],{type:'application/json'}));
 const a=node('a');a.href=url;a.download=`housing-history-${site}-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){error(e);}
};
refresh().catch(error);

globalThis.addEventListener?.('languagechange',()=>{
 for(const option of $('provider').options)option.textContent=SITES[option.value].name+(ACTIVE_SITES[option.value]?'':t('ui.114'));
 if(current)reapply();else refresh();
});
