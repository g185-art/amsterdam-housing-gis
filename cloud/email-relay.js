import {assertRuntimeProvenance,runtimeExpectation} from './runtime-provenance.js';
// Loopback PostgreSQL subscription path. No housing collection or availability ingestion.
import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
import {poolFor,migrate} from './database.js';import {PostgresSubscriptionStore,startEmailMaintenance} from './email-store.js';
import {reserveEmailBudget} from './email-outbox.js';import {deliveryLimits} from './email-worker.js';import {createRelay} from '../scripts/email-relay.mjs';
export async function startEmailRelay(env=process.env){
 if(env.EMAIL_SUBSCRIPTIONS_ENABLED!=='true')return {status:'disabled'};
 const expected=runtimeExpectation(env);if(env.EMAIL_VERIFICATION_ENABLED==='true'&&expected.mode!=='production')throw Error('Private pilot cannot send real verification mail');
 const limits=deliveryLimits(env);if(!env.DATABASE_URL)throw Error('PostgreSQL Email configuration required');
 const pool=poolFor(env.DATABASE_URL);
 let stopMaintenance;try{await migrate(pool);await assertRuntimeProvenance(pool,expected);const store=new PostgresSubscriptionStore(pool);stopMaintenance=await startEmailMaintenance(store);
  const server=createRelay({store,ledgerDir:resolve('work/email-delivery'),apiKey:env.RESEND_API_KEY,from:env.EMAIL_FROM,streamId:'postgres-email-v1',extensionId:env.EMAIL_EXTENSION_ID,
   verificationEnabled:env.EMAIL_VERIFICATION_ENABLED==='true',reserveVerification:()=>reserveEmailBudget(pool,limits)});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(8767,'127.0.0.1',resolve);});
  return {status:'started',close:async()=>{await new Promise(resolve=>server.close(resolve));await stopMaintenance?.();await pool.end();}};
 }catch(error){await stopMaintenance?.();await pool.end();throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const relay=await startEmailRelay();if(relay.close)for(const name of ['SIGINT','SIGTERM'])process.once(name,()=>{relay.close().catch(()=>{process.exitCode=1;});});}
 catch(error){console.error(JSON.stringify({operation:'email-subscriptions',status:'failed',code:error?.code||error?.name||'Error'}));process.exitCode=1;}
}
