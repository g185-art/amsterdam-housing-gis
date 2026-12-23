import {TARGETS} from '../providers/registry.js';
import {monitorSnapshot} from './status.js';
import {WATCH_SITES} from '../config.js';
import {canonicalRoomId} from '../model/v0-projection.js';

export function websiteSender(sender){
 try{
  const u=new URL(sender.url);
  return sender.frameId===0&&Number.isInteger(sender.tab?.id)&&
   ['http://127.0.0.1:4187','https://amsterdam-housing-intelligence.housing-watch.workers.dev'].includes(u.origin)&&
   ['/','/index.html'].includes(u.pathname);
 }catch{return false;}
}

// Pages already open at install time have no declarative content script.
// Attach only the same read-only script, never reload the user's page.
export async function connectOpenWebsites(){
 const tabs=await chrome.tabs.query({url:['https://amsterdam-housing-intelligence.housing-watch.workers.dev/*','http://127.0.0.1/*']});
 await Promise.allSettled(tabs.filter(tab=>websiteSender({url:tab.url,frameId:0,tab})).map(async tab=>{
  try{
   if(await chrome.tabs.sendMessage(tab.id,{type:'ahi-refresh-status'},{frameId:0})===true)return;
  }catch{} // No receiver on a previously open document.
  await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},files:['website-status.js']});
 }));
}

// No provider responses, user settings, profile, tabs, logs or notification history.
export function siteSummary(state,now=Date.now()){
 if(!state?.enabled)return {enabled:false,rows:[]};
 const rows=monitorSnapshot(state,now).rows.map(row=>{
  const s=state.sites?.[row.watchId||row.id]||{};
  const valid=at=>Number.isSafeInteger(at)&&at>0&&at<=now?at:null;
  const lastCheck=valid(row.lastCheck),lastSuccess=valid(row.lastSuccess);
  const pending=s.tabId&&s.pendingSince>(s.lastChecked||0)&&now>=s.pendingSince&&now-s.pendingSince<=45000;
  const status=row.paused?'watchPaused':pending?'watchChecking':!s.tabId?'watchWaiting':
   row.errorType==='partial'&&row.hints.length?'watchPartial':
   s.diagnostics?.status==='monitor_unverified'&&!row.pageOnly||row.errorType||s.failures||s.historyError?'watchFailed':!lastCheck||!lastSuccess||row.status!=='healthy'?'watchWaiting':
   row.pageOnly?(row.pageSignal==='reviewOpening'?'noticeReview':row.pageSignal==='noHomes'?'noticeClosed':'pageWatch'):'watchChecked';
  const rooms={};
  // Experimental checks may report health, never room-level vacancy signals.
  if(status==='watchChecked' && TARGETS[row.id]?.status==='supported'){
   for(const plan of row.plans){
    if(plan.checkedAt<s.lastChecked||plan.checkedAt>now||plan.entityType==='unit')continue;
    try{
     const id=canonicalRoomId(WATCH_SITES[row.id].normalize(plan,plan.checkedAt),row.id,row.building_id);
     if(!id?.startsWith(row.building_id+':room-type:id:'))continue;
     const key=id.replace(':room-type:id:',':type:');
     const value=plan.status==='available'?'watchReview':plan.status==='unavailable'?'noOpeningSeen':'watchWaiting';
     rooms[key]=rooms[key]&&rooms[key]!==value?'watchReview':value;
    }catch{} // Unmatched identities never inherit a room result.
   }
  }
  return {id:row.building_id,status,rooms,lastCheck,lastSuccess,until:pending?s.pendingSince+45000:row.expiresAt};
 });
 return {enabled:true,rows};
}
