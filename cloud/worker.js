import {setTimeout as sleep} from 'node:timers/promises';
import {configuration} from './config.js';import {poolFor,migrate,seed} from './database.js';
import {transport} from './transport.js';import {runTarget} from './store.js';
// Legacy Node acquisition is opt-in. Never run it alongside the extension.
if(process.env.LEGACY_NODE_COLLECTOR_ENABLED!=='true') throw Error('Legacy Node collector disabled; use Chrome extension collection');
const config=configuration({...process.env,MONITOR_TARGETS:process.env.MONITOR_TARGETS ?? ''}),pool=poolFor(config.databaseUrl),collector=transport(),stop=new AbortController();
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>stop.abort());
try{await migrate(pool);await seed(pool,config.targets);
 console.log(JSON.stringify({event:'worker_started',enabled:config.targets.filter(t=>t.enabled).map(t=>t.id)}));
 if(!config.targets.some(t=>t.enabled)&&!stop.signal.aborted)await new Promise(resolve=>stop.signal.addEventListener('abort',resolve,{once:true}));
 await Promise.all(config.targets.filter(t=>t.enabled).map(async target=>{
 while(!stop.signal.aborted){try{const result=await runTarget(pool,target,collector,{signal:stop.signal});if(!result.skipped)console.log(JSON.stringify({event:'provider_check',target:target.id,...result}));}
 catch(e){console.error(JSON.stringify({event:'worker_error',target:target.id,code:e.code || e.name}));await sleep(10000,null,{signal:stop.signal}).catch(()=>{});}
 await sleep(1000,null,{signal:stop.signal}).catch(()=>{});
 }
 }));
}catch(e){console.error(JSON.stringify({event:'startup_failed',code:e.code || e.name}));process.exitCode=1;}
finally{await collector.close();await pool.end();}
