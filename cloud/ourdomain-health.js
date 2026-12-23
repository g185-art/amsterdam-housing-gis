import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {freshMonitor} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

// Distinct observed checks only. An export or browser heartbeat is not a source check.
export function recordChecks(db,snapshot,now){
 const metrics=db.ourDomain??={};
 for(const id of ['domain','domain-diemen']){
  const t=TARGETS[id],m=snapshot.monitorStatus.find(x=>x.monitor_id===id);
  const row=metrics[id]??={checks:0,valid:0,lastCheck:null,lastValid:null,maxGapMs:0};
  if(!m||m.source_url!==t.applicationUrl||m.building_id!==t.building_id||m.provider!==t.provider){
   row.status='missing_or_wrong_source';continue;
  }
  const at=Date.parse(m.last_checked),success=Date.parse(m.last_success);
  if(!Number.isFinite(at)||at>now){row.status='invalid_time';continue;}
  if(row.lastCheck!==null&&at<row.lastCheck)throw Error('Older source check');
  const fresh=freshMonitor(m,now);
  const listings=snapshot.listings.filter(l=>l.monitor_id===id);
  const complete=listings.length>0&&listings.every(l=>l.observation_fresh&&
    ['available','unavailable'].includes(l.availability_status)&&
    Date.parse(l.observed_at)>=at&&Date.parse(l.observed_at)<=success);
  const valid=m.status==='VERIFIED'&&fresh&&complete&&success>=at;
  row.status=m.status!=='VERIFIED'?m.status:!fresh?'stale':valid?'ok':'incomplete';
  row.expires=at+m.freshness_threshold_ms;
  if(row.lastCheck===at)continue;
  if(row.lastCheck!==null)row.maxGapMs=Math.max(row.maxGapMs,at-row.lastCheck);
  row.firstCheck??=at;
  row.lastCheck=at;
  row.checks++;
  if(valid){row.valid++;row.lastValid=success;}
 }
}
