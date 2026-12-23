export const localPage=()=>globalThis.location?.origin==='http://127.0.0.1:8765'&&['/','/gis.html','/dashboard.html','/validation.html'].includes(location.pathname);
export function localMonitor(action,site,timeoutMs=12000){
 if(!localPage())return Promise.reject(Error('Local extension connection is unavailable here.'));
 return new Promise((resolve,reject)=>{
 const id=crypto.randomUUID();let retry;
 const receive=event=>{if(event.source!==window||event.origin!==location.origin||event.data?.channel!=='housing-local-response'||event.data.id!==id)return;cleanup();const r=event.data.result;r?.error?reject(Error(r.error)):resolve(r);};
 const cleanup=()=>{clearTimeout(timeout);clearInterval(retry);window.removeEventListener('message',receive);};
 const timeout=setTimeout(()=>{cleanup();reject(Error('请在 Chrome 扩展管理页重新加载 Amsterdam Housing Monitor，然后刷新此页面。'));},timeoutMs);
 const send=()=>window.postMessage({channel:'housing-local-request',id,action,site},location.origin);
 window.addEventListener('message',receive);send();
 // Startup content scripts may attach after this module. Only retry read-only discovery.
 if(action==='get-state')retry=setInterval(send,500);
 });
}
// Connecting a dashboard or GIS reader must never open provider tabs.
export function connectLocalMonitor(){
 return localMonitor('get-state');
}

// Read only the last successful page sample. Old versions retain missing plans
// and rewrite checkedAt, so exclude their synthetic "missing from response" rows.
export function localObservations(state,now=Date.now()){
 const threshold=Math.min(750000,Math.max(180000,(state.settings?.interval||60)*2500));
 return Object.entries(state.sites||{}).map(([id,s])=>{
  const checked=s.lastChecked,until=checked+threshold;
  const valid=state.enabled&&s.tabId&&!s.paused&&!s.failures&&!s.errorType&&
    Number.isSafeInteger(checked)&&checked>0&&checked<=s.lastGood&&s.lastGood<=now&&until>now;
  const items=[];
  if(valid)for(const plan of Object.values(s.plans||{})){
   if(!Number.isSafeInteger(plan.checkedAt)||plan.checkedAt<checked||plan.checkedAt>s.lastGood||
      typeof plan.name!=='string'||/条目未包含在当前响应中/.test(plan.evidence))continue;
   items.push({name:plan.name.slice(0,250),term:/^\d+$/.test(plan.academicTermId)?String(plan.academicTermId):'',
    rent:typeof plan.rent==='string'?plan.rent.slice(0,90):'',unit:plan.entityType==='unit',
    review:plan.status==='available'&&s.diagnostics?.status==='monitor_ok_available'});
  }
  const status=!state.enabled?'localStopped':s.paused?'watchPaused':s.failures||s.errorType?'watchFailed':
    !items.length?'watchWaiting':s.diagnostics?.status?.startsWith('monitor_ok_')?'watchChecked':'watchPartial';
  return {id,status,checked,until,items,historyError:!!s.historyError};
 });
}
