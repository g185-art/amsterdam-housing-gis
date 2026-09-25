import {activeAdapters} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
export function configuration(env=process.env){
 const selected=(env.MONITOR_TARGETS ?? Object.keys(activeAdapters).join(',')).split(',').filter(Boolean);
 for(const id of selected)if(!activeAdapters[id])throw Error('Unsupported monitor target: '+id);
 const targets=Object.entries(activeAdapters).map(([id,adapter])=>{
 const key=id.toUpperCase().replaceAll('-','_'),seconds=Number(env[key+'_INTERVAL_SECONDS'] || (id.startsWith('xior-')?120:id==='student-experience'?90:60));
 if(!Number.isInteger(seconds)||seconds<60||seconds>3600)throw Error('Interval must be 60–3600 seconds: '+id);
 const mode=env[key+'_TRANSPORT'] || (id.startsWith('xior-')?'browser':'http');
 if(!['http','browser'].includes(mode))throw Error('Invalid transport: '+id);
 return {id,adapter,enabled:selected.includes(id),interval:seconds*1000,mode};
 });
 return {databaseUrl:env.DATABASE_URL,port:Number(env.PORT || 3000),targets};
}
