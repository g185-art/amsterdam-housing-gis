import {TARGETS} from '../providers/registry.js';
import {loadRegistry} from '../gis/registry.js';
import {projectV0} from './v0-projection.js';
// Read selected keys together. No writes, report ingestion, migration or start.
export async function readV0Service({area=chrome.storage.local,loadProperties=loadRegistry,now=Date.now()}={}){
 const keys=Object.keys(TARGETS).map(id=>'housingHistoryV1:'+id);
 const [properties,snapshot]=await Promise.all([loadProperties(),area.get(['housingWatchV1',...keys])]);
 const histories={};
 for(const id of Object.keys(TARGETS)){
  const h=snapshot['housingHistoryV1:'+id];if(h)histories[id]=h;
 }
 const result=projectV0({properties,targets:TARGETS,state:snapshot.housingWatchV1,histories,now,verifiedTargets:Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported&&t.status!=='experimental').map(t=>t.id)});
 if(new TextEncoder().encode(JSON.stringify(result)).length>64*1024*1024)throw Error('V0 snapshot exceeds 64 MiB; export stream for offline analysis');
 return result;
}
