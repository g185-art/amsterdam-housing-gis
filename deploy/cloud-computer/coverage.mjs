import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {recordChecks} from '../../cloud/ourdomain-health.js';
import {validateSnapshot} from '../../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const slot=300000,total=864,ids=['domain','domain-diemen'];
export function sample(state,envelope,now){
 state.start??=now;
 if(now<(state.sampled??state.start))throw Error('Clock rollback');
 state.sampled=now;
 const exported=Date.parse(envelope?.exportedAt);
 if(!Number.isFinite(exported)||exported>now||exported<state.start||
    exported<(state.exported??0))throw Error('Invalid or old export');
 const next=structuredClone(state);
 const snapshot=validateSnapshot(envelope.snapshot);
 for(const m of snapshot.monitorStatus){
  if(ids.includes(m.monitor_id)&&(Date.parse(m.last_checked)>exported||Date.parse(m.last_success)>exported))
   throw Error('Observation after export');
 }
 recordChecks(next,snapshot,now);
 for(const id of ids){
  const r=next.ourDomain[id],index=Math.floor((r.lastCheck-next.start)/slot);
  r.slots??=[];
  if(r.status==='ok'&&r.lastCheck<next.start)
   r.status='outside_observation_window';
  if(r.status==='ok'&&index>=0&&index<total&&!r.slots.includes(index))r.slots.push(index);
 }
 next.exported=exported;
 return next;
}
export function report(state,now){
 const completed=Math.min(total,Math.floor((now-state.start)/slot));
 const sources=ids.map(id=>{
  const r=state.ourDomain?.[id];
  const covered=r?.slots.filter(i=>i<completed).length??0;
  const status=!r?'missing':r.status==='ok'&&r.expires<now?'stale':r.status;
  return {id,status,covered,missed:completed-covered,ratio:completed?covered/completed:null,
   lastValid:r?.lastValid?new Date(r.lastValid).toISOString():null};
 });
 const healthy=!state.error&&now>=state.sampled&&now-state.sampled<=120000&&sources.every(s=>s.status==='ok');
 return {started:new Date(state.start).toISOString(),completed,total,healthy,error:state.error,
  lastSample:new Date(state.sampled).toISOString(),lastExport:state.exported?new Date(state.exported).toISOString():null,
  sources,meetsCoverage:completed===total&&healthy&&sources.every(s=>s.ratio>=0.95)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {AHI_COVERAGE_DIR:dir,HOUSING_SNAPSHOT_FILE:file}=process.env;
 if(!dir||!isAbsolute(dir))throw Error('Set AHI_COVERAGE_DIR to an existing private directory');
 const path=join(dir,'coverage.json'),now=Date.now();
 let state=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{start:now,sampled:now};
 if(process.argv[2]==='sample'){
  try{state=sample(state,JSON.parse(readFileSync(file,'utf8')),now);delete state.error;}
  catch{state.error='missing_invalid_or_older_snapshot';}
  writeFileSync(path+'.tmp',JSON.stringify(state),{mode:0o600});
  renameSync(path+'.tmp',path);
 }else if(process.argv[2]!=='status')throw Error('Expected sample or status');
 const result=report(state,now);
 console.log(JSON.stringify(result));
 if(!result.healthy)process.exitCode=1;
}
