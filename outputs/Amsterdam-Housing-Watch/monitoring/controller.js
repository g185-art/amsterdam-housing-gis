import {monitorSnapshot} from './status.js';
export function controllerStatus(state,now=Date.now()){
 const snapshot=monitorSnapshot(state,now),errors=[];
 for(const row of snapshot.rows){const r=state?.sites?.[row.id];if(!state?.enabled)continue;
 const kind=r?.errorType==='network'?'network':['structure','missing-target'].includes(r?.errorType)?'parser':r?.errorType;
 if(kind||r?.failures||r?.paused||r?.diagnostics?.status==='monitor_parse_error'||r?.diagnostics?.status==='monitor_network_error')errors.push({target:row.name,kind:kind || r.diagnostics?.status || 'monitor',message:r.status});
 else if(row.status==='degraded'&&r?.lastGood)errors.push({target:row.name,kind:'unverified',message:r.status});
 else if(!r?.lastGood&&r?.pendingSince&&now-r.pendingSince>45000)errors.push({target:row.name,kind:'network',message:'No successful response'});
 }
 const next=Object.values(state?.sites || {}).filter(r=>!r.paused&&r.nextAt>now).map(r=>r.nextAt);
 return {enabled:!!state?.enabled,status:!state?.enabled?'stopped':errors.length?'error':snapshot.status==='RUNNING'?'running':'starting',lastCheck:snapshot.lastCheck,nextCheck:state?.enabled&&next.length?Math.min(...next):null,errors};
}
export async function sendCommand(type){const result=await chrome.runtime.sendMessage({type});if(result?.error)throw Error(result.error);return result;}
export const startMonitoring=()=>sendCommand('start');
export const stopMonitoring=()=>sendCommand('stop');
export const getMonitoringStatus=()=>sendCommand('monitoring-status');
