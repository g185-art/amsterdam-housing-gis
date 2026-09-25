import {TARGETS} from '../providers/registry.js';
export function monitorSnapshot(state,now=Date.now()){
 const targets=Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported);
 const threshold=Math.max(180000,(state?.settings?.interval || 60)*2500);
 const rows=targets.map(target=>{
  const r=state?.sites?.[target.id],plans=Object.values(r?.plans || {});
  const healthy=!!r?.lastGood&&!!r?.tabId&&!r.paused&&!r.failures&&!r.historyError&&(!r.diagnostics||r.diagnostics.status.startsWith('monitor_ok_'))&&now-r.lastGood<=threshold&&plans.length>0&&plans.every(p=>p.status!=='unknown'&&p.checkedAt&&now-p.checkedAt<=threshold);
  return {...target,status:!state?'disconnected':!state.enabled?'stopped':healthy?'healthy':'degraded',lastCheck:r?.lastChecked || null,lastSuccess:r?.lastGood || null,plans,detail:r?.status || null};
 });
 const available=rows.filter(r=>r.status==='healthy').flatMap(r=>r.plans.filter(p=>p.status==='available').map(p=>({...p,target:r.id,property:r.name}))).sort((a,b)=>b.checkedAt-a.checkedAt);
 return {status:!state?'DISCONNECTED':!state.enabled?'STOPPED':rows.some(r=>r.status!=='healthy')||state.noticeError?'DEGRADED':'RUNNING',rows,available,
 providerCount:new Set(rows.map(r=>r.provider)).size,lastCheck:Math.max(0,...rows.map(r=>r.lastCheck || 0))||null,
 latestDetection:(state?.events || []).filter(e=>e.kind==='available').sort((a,b)=>b.at-a.at)[0] || null};
}
