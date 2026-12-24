import {buildingAvailability,freshMonitor} from '../model/website-client.js';
import {watchMode} from '../model/watch-mode.js';

// A negative refers only to the observed rows. V0 has no building-wide coverage proof.
export function displayState(snapshot,id,{device=false,local,connected=false,enabled=false}={},now=Date.now()){
 const mode=watchMode(id);
 const monitors=snapshot?.monitorStatus.filter(m=>m.building_id===id)??[];
 const last=Math.max(0,...monitors.map(m=>Date.parse(m.last_checked)||0),Number.isSafeInteger(local?.lastCheck)?local.lastCheck:0);
 const state=key=>({key,last:last<=now?last:0});
 if(!monitors.length||device){
  if(local?.lastSuccess&&local.until<=now)return state('expired');
  if(mode==='staticOnly'||mode==='watchNotice')return state('reference');
  if(mode==='watchManualOnly'||(connected&&(!enabled||!local)))return state('unwatched');
  if(local)return state('uncertain');
  return state(snapshot?'unwatched':'unlinked');
 }
 if(monitors.some(m=>m.status==='OFFLINE'))return state('unlinked');
 if(monitors.some(m=>m.status!=='VERIFIED'))return state('uncertain');
 if(monitors.some(m=>!freshMonitor(m,now)))return state('expired');
 if(buildingAvailability(snapshot,id,now).kind==='available')return state('openNow');
 const rows=snapshot.listings.filter(l=>l.building_id===id);
 if(!rows.length)return state('uncertain');
 const ages=rows.map(l=>{
  const age=now-Date.parse(l.observed_at);
  const ttl=monitors.find(m=>m.monitor_id===l.monitor_id)?.freshness_threshold_ms;
  return {age,ttl};
 });
 if(ages.some(({age,ttl})=>age>ttl))return state('expired');
 return state(rows.every((l,i)=>ages[i].age>=0&&ages[i].age<=ages[i].ttl&&l.observation_fresh&&l.availability_status==='unavailable')?'noneSeen':'uncertain');
}

const paths={
 pulse:'M2 12h5l3-9 4 18 3-9h5',shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6',
 globe:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0 M2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20',
 search:'M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0 M15 15l6 6',
 filters:'M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z',
 bell:'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z M10 20q2 2 4 0M12 3V1',
 place:'M20 10q0 5-8 12-8-7-8-12a8 8 0 0 1 16 0 M15 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
 arrow:'M9 5l7 7-7 7',sort:'M6 20V4L2 8m4-4 4 4m8-4v16l-4-4m4 4 4-4',
 openNow:'M4 12l5 5L20 6',noneSeen:'M6 12h12',uncertain:'M8 8a4 4 0 1 1 6 3q-2 1-2 3m0 4v.1',
 unlinked:'M2 2l20 20M5 12q3-3 6-2m-2 6 2-1m1 5h.1M2 7l2-1m6-1q7-1 12 3m-6 3 3 1',
 expired:'M12 7v5l4 2M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0',
 reference:'M4 4h16v16H4zM8 9h8m-8 5h6',unwatched:'M8 6v12m8-12v12',
};
export function icon(key){
 return `<svg class="icon" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
