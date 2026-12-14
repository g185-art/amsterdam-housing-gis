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

// No provider responses, user settings, profile, tabs, logs or notification history.
export function siteSummary(state,now=Date.now()){
 if(!state?.enabled)return {enabled:false,rows:[]};
 const rows=monitorSnapshot(state,now).rows.map(row=>{
  const s=state.sites?.[row.id]||{};
  const pending=s.tabId&&s.pendingSince>(s.lastChecked||0)&&now>=s.pendingSince&&now-s.pendingSince<=45000;
  const status=row.paused?'watchPaused':pending?'watchChecking':!s.tabId?'watchWaiting':
   row.errorType==='partial'&&row.hints.length?'watchPartial':
   row.errorType||s.failures?'watchFailed':row.status!=='healthy'?'watchWaiting':
   row.pageOnly?'pageWatch':'watchChecked';
  const rooms={};
  if(status==='watchChecked'){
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
  return {id:row.building_id,status,rooms,until:pending?s.pendingSince+45000:row.expiresAt};
 });
 return {enabled:true,rows};
}
