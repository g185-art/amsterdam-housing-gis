import {monitorSnapshot} from './status.js';
export function controllerStatus(state,now=Date.now()){
 const snapshot=monitorSnapshot(state,now),errors=[];
 for(const row of snapshot.rows){const r=state?.sites?.[row.watchId||row.id];if(!state?.enabled)continue;
 const kind=r?.errorType==='network'?'network':['structure','missing-target'].includes(r?.errorType)?'parser':r?.errorType;
 if(kind||r?.failures||r?.paused||r?.diagnostics?.status==='monitor_parse_error'||r?.diagnostics?.status==='monitor_network_error')errors.push({target:row.name,kind:kind || r.diagnostics?.status || 'monitor',message:r.status});
 else if(row.status==='degraded'&&r?.lastGood)errors.push({target:row.name,kind:'unverified',message:r.status});
 else if(!r?.lastGood&&r?.pendingSince&&now-r.pendingSince>45000)errors.push({target:row.name,kind:'network',message:'No successful response'});
 }
 const next=snapshot.rows.map(row=>state?.sites?.[row.watchId||row.id]).filter(Boolean).filter(r=>!r.paused&&r.nextAt>now).map(r=>r.nextAt);
 return {targetIds:state?.settings?.targetIds,rows:snapshot.rows.map(({id,status,lastCheck,lastSuccess,paused,errorType,restriction,pageSignal,hints,expiresAt})=>({id,status,lastCheck,lastSuccess,paused,errorType,restriction,pageSignal,hints,expiresAt})),noticeError:!!state?.noticeError,enabled:!!state?.enabled,status:!state?.enabled?'stopped':errors.length?'error':snapshot.status==='RUNNING'?'running':'starting',lastCheck:snapshot.lastCheck,nextCheck:state?.enabled&&next.length?Math.min(...next):null,errors};
}
export async function sendCommand(type,options={}){const result=await chrome.runtime.sendMessage({type,...options});if(result?.error)throw Error(result.error);return result;}
export const startMonitoring=(targetIds,connectWebsite)=>sendCommand('start',{targetIds,connectWebsite});
export const stopMonitoring=()=>sendCommand('stop');
export const getMonitoringStatus=()=>sendCommand('monitoring-status');
