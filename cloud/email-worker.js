import {assertRuntimeProvenance,runtimeExpectation} from './runtime-provenance.js';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {poolFor,migrate} from './database.js';
import {dispatchOne,registerRealEmailTransport} from './email-outbox.js';
import {PostgresSubscriptionStore,startEmailMaintenance} from './email-store.js';
import {formatAvailability} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';
// No injected qualification in this production factory. Provider acceptance is not inbox delivery.
export function createProviderTransport({apiKey,from}){
 if(!apiKey||!from)throw Error('Email provider configuration required');
 return registerRealEmailTransport(async(event,subscriber,key)=>{
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':key},
   body:JSON.stringify({from,to:[subscriber.email],subject:`Housing availability: ${event.property||event.provider}`,text:formatAvailability(event)}),signal:AbortSignal.timeout(12000)});
  if(response.status===429||response.status>=500)return {status:'retry',code:'provider_'+response.status};
  if(!response.ok)return {status:'failed',code:'provider_'+response.status};
  const body=await response.json();return typeof body.id==='string'&&body.id?{status:'accepted',id:body.id}:{status:'uncertain',code:'missing_receipt'};
 });
}
export function deliveryLimits(env){
 const dailyLimit=Number(env.EMAIL_DAILY_LIMIT??0),monthlyLimit=Number(env.EMAIL_MONTHLY_LIMIT??0);
 if(![dailyLimit,monthlyLimit].every(v=>Number.isSafeInteger(v)&&v>0))throw Error('Explicit positive daily/monthly Email limits required');
 return {dailyLimit,monthlyLimit};
}
export async function runEmailWorker(env=process.env,{poolFactory=poolFor,transportFactory=createProviderTransport,signal,once=false,log=console.log}={}){
 // Disabled mode does not open a database, apply migrations, inspect credentials or create transport.
 if(env.EMAIL_SEND_ENABLED!=='true')return {status:'disabled'};
 if(env.EMAIL_RUNTIME_MODE==='private-pilot')return {status:'disabled',reason:'private-pilot'};
 const expected=runtimeExpectation(env);if(expected.mode!=='production')throw Error('Production Email runtime required');
 const limits=deliveryLimits(env);if(!env.DATABASE_URL||!env.RESEND_API_KEY||!env.EMAIL_FROM)throw Error('Email worker configuration required');
 const pool=poolFactory(env.DATABASE_URL);let transport;
 let stopMaintenance;try{await migrate(pool);await assertRuntimeProvenance(pool,expected);transport=transportFactory({apiKey:env.RESEND_API_KEY,from:env.EMAIL_FROM});const store=new PostgresSubscriptionStore(pool);stopMaintenance=await startEmailMaintenance(store);
  let result;do{if(signal?.aborted)break;result=await dispatchOne(pool,{...limits,enabled:true,transport});
   log(JSON.stringify({operation:'email-outbox',status:result.status,id:result.id??null}));
   if(!once)await sleep(1000,null,{signal}).catch(()=>{});
  }while(!once&&!signal?.aborted);return result??{status:'stopped'};
 }finally{await stopMaintenance?.();await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const stop=new AbortController();for(const name of ['SIGTERM','SIGINT'])process.once(name,()=>stop.abort());
 try{await runEmailWorker(process.env,{signal:stop.signal});}catch(error){console.error(JSON.stringify({operation:'email-worker',status:'failed',code:error?.code||error?.name||'Error'}));process.exitCode=1;}
}
