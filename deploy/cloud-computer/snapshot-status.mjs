import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validateSnapshot} from '../../outputs/Amsterdam-Housing-Watch/model/website-client.js';
export function summarize(envelope,now=Date.now()){
 if(!envelope||!Number.isFinite(Date.parse(envelope.exportedAt)))throw Error('Snapshot export timestamp missing');
 const snapshot=validateSnapshot(envelope.snapshot);
 return {last_export_at:envelope.exportedAt,targets:snapshot.monitorStatus.map(m=>{
  const check=Date.parse(m.last_checked),success=Date.parse(m.last_success),age=now-success;
  return {monitor_id:m.monitor_id,status:m.status,last_checked:m.last_checked,last_success:m.last_success,
   stale:!Number.isFinite(check)||!Number.isFinite(success)||now-check<0||age<0||now-check>m.freshness_threshold_ms||age>m.freshness_threshold_ms,
   reason:m.reason};
 })};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const envelope=JSON.parse(await fs.readFile(process.argv[2],'utf8'));console.log(JSON.stringify(summarize(envelope),null,2));}
 catch{console.error('Snapshot is missing, unreadable or invalid; no current data can be asserted');process.exitCode=1;}
}
