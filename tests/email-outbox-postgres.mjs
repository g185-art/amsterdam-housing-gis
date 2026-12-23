// Disposable PostgreSQL only. All source/mail transports are injected; no .env reads.
import EmbeddedPostgres from 'embedded-postgres';
import {trackTestPool,endTestPool} from './helpers/postgres-cleanup.mjs';
import {prepareTestPostgres} from '../scripts/prepare-test-postgres.mjs';
await prepareTestPostgres();
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomBytes} from 'node:crypto';import assert from 'node:assert/strict';
import {poolFor,migrate,seed} from '../cloud/database.js';import {configuration} from '../cloud/config.js';import {runTarget,saveRun} from '../cloud/store.js';
const dir=await mkdtemp(join(tmpdir(),'email-pg-'));const password=randomBytes(20).toString('hex');const port=Number(process.env.EMAIL_TEST_PG_PORT||55448);
const pg=new EmbeddedPostgres({databaseDir:dir,user:'emailtest',password,port,persistent:false,postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});let pool;const checks=[];
try{
 await pg.initialise();await pg.start();await pg.createDatabase('emailtest');pool=trackTestPool(poolFor(`postgresql://emailtest:${password}@127.0.0.1:${port}/emailtest`));await migrate(pool);await migrate(pool);
 const {provisionRuntimeProvenance,assertRuntimeProvenance}=await import('../cloud/runtime-provenance.js');
 const runtime={runtimeId:'00000000-0000-4000-8000-000000000001',mode:'production'};await provisionRuntimeProvenance(pool,runtime);
 await assert.rejects(provisionRuntimeProvenance(pool,{...runtime,mode:'private-pilot'}),/mismatch/);checks.push('immutable actual database production/pilot binding');
 const {PostgresSubscriptionStore}=await import('../cloud/email-store.js');const {enqueueCommittedEvents,dispatchOne,reserveEmailBudget}=await import('../cloud/email-outbox.js');
 const store=new PostgresSubscriptionStore(pool);let c=await store.challenge('one@example.invalid');const s=await store.verify(c.token);await assert.rejects(store.challenge('one@example.invalid'),/minute/);await assert.rejects(store.verify(c.token));
 const sub=await store.subscribe(s,'domain-diemen');await assert.rejects(store.unsubscribe('bad',sub.subscription_id));checks.push('PG proof, ownership, durable cooldown');
 await seed(pool,configuration({MONITOR_TARGETS:'domain-diemen'}).targets);const target=configuration({}).targets.find(t=>t.id==='domain-diemen');
 const collector={check:async()=>({plans:[{sourceId:'unit_email',entityType:'unit',providerListingId:'email',roomTypeId:'1106316',name:'Synthetic email fixture',status:'available',rent:'€ 1399'}],complete_unit_types:['1106316']})};
 const run=await runTarget(pool,target,collector,{force:true});assert.equal(Number((await pool.query('SELECT count(*) AS n FROM email_outbox')).rows[0].n),0);checks.push('injected collector cannot enqueue production mail');
 // Only this disposable fixture DB simulates owner-reviewed provenance. No production path accepts caller flags.
 await pool.query("UPDATE email_event_evidence SET provenance='production',runtime_id='00000000-0000-4000-8000-000000000001' WHERE run_id=$1",[run.runId]);
 const enqueue=async()=>{const client=await pool.connect();try{await client.query('BEGIN');const n=await enqueueCommittedEvents(client,{runId:run.runId,qualifiedTargets:['domain-diemen']});await client.query('COMMIT');return n;}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}};
 assert.equal(await enqueue(),1);assert.equal(await enqueue(),0);checks.push('durable unique committed event/subscriber snapshot');
 let sends=[];const options={enabled:true,qualifiedTargets:['domain-diemen'],dailyLimit:10,monthlyLimit:20,transport:async(event,recipient,key)=>{const ioClient=await pool.connect();try{await ioClient.query('BEGIN');await ioClient.query('SELECT data FROM email_subscription_state WHERE id=1 FOR UPDATE NOWAIT');await ioClient.query('ROLLBACK');}finally{ioClient.release();}
 sends.push({event,recipient,key});return {status:'accepted',id:'fixture'};}};
 const results=await Promise.all([dispatchOne(pool,options),dispatchOne(pool,options)]);assert.equal(sends.length,1);assert.ok(results.some(r=>r.status==='accepted'));assert.equal((await dispatchOne(pool,options)).status,'idle');checks.push('concurrent workers single dispatch');
 // Reuse the persisted synthetic row for isolated fault scenarios, preserving the stable key.
 const reset=async()=>pool.query("UPDATE email_outbox SET status='pending',attempts=0,next_attempt_at=now()-interval '1 second',lease_until=NULL,lease_token=NULL WHERE subscription_id=$1",[sub.subscription_id]);
 await reset();await store.unsubscribe(s,sub.subscription_id);assert.equal((await dispatchOne(pool,options)).status,'skipped');assert.equal(sends.length,1);checks.push('unsubscribe rechecked before dispatch');
 await store.transact(db=>{db.subscriptions.find(v=>v.subscription_id===sub.subscription_id).unsubscribed_at=null;db.subscriptions.find(v=>v.subscription_id===sub.subscription_id).enabled=true;return null;});
 await reset();await pool.query("UPDATE email_event_evidence SET provenance='unverified'");assert.equal((await dispatchOne(pool,options)).status,'skipped');assert.equal(sends.length,1);await pool.query("UPDATE email_event_evidence SET provenance='production'");checks.push('provenance rechecked before dispatch');
 await reset();let payloads=[];let keys=[];const retry={...options,transport:async(e,_s,key)=>{payloads.push(JSON.stringify(e));keys.push(key);return {status:'retry',code:'429'};}};assert.equal((await dispatchOne(pool,retry)).status,'retry');assert.equal((await dispatchOne(pool,retry)).status,'idle');await pool.query("UPDATE email_outbox SET next_attempt_at=now()-interval '1 second'");await pool.query("UPDATE listings SET data=jsonb_set(data,'{rent}','9999'::jsonb)");assert.equal((await dispatchOne(pool,{...options,transport:async(e,_s,key)=>{payloads.push(JSON.stringify(e));keys.push(key);return {status:'accepted',id:'fixture2'};}})).status,'accepted');assert.equal(new Set(keys).size,1);assert.equal(new Set(payloads).size,1,'Retry payload must remain immutable when current listing changes');checks.push('bounded delayed retry with stable provider key');
 await reset();await pool.query("UPDATE email_outbox SET attempts=3");assert.equal((await dispatchOne(pool,options)).status,'failed');checks.push('finite retry ceiling');
 await reset();await pool.query("UPDATE email_outbox SET status='sending',lease_until=now()-interval '1 second',lease_token='old'");assert.equal((await dispatchOne(pool,options)).status,'accepted');checks.push('expired lease recovered');
 await reset();const spent=Number((await pool.query("SELECT used FROM email_budgets WHERE period='day'")).rows[0].used);assert.equal((await dispatchOne(pool,{...options,dailyLimit:spent})).status,'budget_exhausted');assert.equal(Number((await pool.query("SELECT used FROM email_budgets WHERE period='day'")).rows[0].used),spent);checks.push('persistent atomic daily budget stops dispatch');
 await reset();assert.equal((await dispatchOne(pool,{...options,transport:async()=>{throw Error('uncertain fixture');}})).status,'uncertain');assert.equal((await dispatchOne(pool,options)).status,'idle');checks.push('uncertain outcome observable and not automatically retried');
 // Shared verification reservations persist and compete atomically with availability attempts.
 const total=Number((await pool.query("SELECT used FROM email_budgets WHERE period='day'")).rows[0].used);
 const reserved=await Promise.all(Array.from({length:4},()=>reserveEmailBudget(pool,{dailyLimit:total+1,monthlyLimit:100})));
 assert.equal(reserved.filter(Boolean).length,1);assert.equal(await reserveEmailBudget(pool,{dailyLimit:total+1,monthlyLimit:100}),false);
 checks.push('verification/availability global budget atomic across concurrent reservations');
 await reset();const month=Number((await pool.query("SELECT used FROM email_budgets WHERE period='month'")).rows[0].used);
 assert.equal((await dispatchOne(pool,{...options,dailyLimit:100,monthlyLimit:month})).status,'budget_exhausted');checks.push('persistent monthly budget independently stops dispatch');
 await reset();await pool.query("UPDATE monitor_state SET last_check_at=now()+interval '1 minute',last_successful_check_at=now()+interval '1 minute' WHERE target_id='domain-diemen'");assert.equal((await dispatchOne(pool,options)).status,'skipped');checks.push('future monitor evidence rejected before transport');
 const runsBefore=Number((await pool.query('SELECT count(*) AS n FROM monitor_runs')).rows[0].n);
 await pool.query("CREATE FUNCTION email_test_abort() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic rollback'; END $$");
 await pool.query('CREATE TRIGGER email_test_abort BEFORE INSERT ON email_event_evidence FOR EACH ROW EXECUTE FUNCTION email_test_abort()');
 const newCollector={check:async()=>({plans:[{sourceId:'unit_new',entityType:'unit',providerListingId:'new',roomTypeId:'1106316',name:'Synthetic new',status:'available',rent:'€ 1400'}],complete_unit_types:['1106316']})};
 await assert.rejects(runTarget(pool,target,newCollector,{force:true}),/synthetic rollback/);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM monitor_runs')).rows[0].n),runsBefore);
 await pool.query('DROP TRIGGER email_test_abort ON email_event_evidence');await pool.query('DROP FUNCTION email_test_abort()');checks.push('event/evidence/outbox failure rolls back complete monitor transaction');
 const secondSession=await store.verify((await store.challenge('two@example.invalid')).token);const second=await store.subscribe(secondSession,'domain-diemen');
 await store.update(secondSession,second.subscription_id,false);
 const run2=await runTarget(pool,target,newCollector,{force:true});await pool.query("UPDATE email_event_evidence SET provenance='production',runtime_id='00000000-0000-4000-8000-000000000001' WHERE run_id=$1",[run2.runId]);
 const client=await pool.connect();try{await client.query('BEGIN');assert.equal(await enqueueCommittedEvents(client,{runId:run2.runId,qualifiedTargets:['domain-diemen']}),1);await client.query('COMMIT');}finally{client.release();}
 await store.update(secondSession,second.subscription_id,true);
 const again=await pool.connect();try{await again.query('BEGIN');assert.equal(await enqueueCommittedEvents(again,{runId:run2.runId,qualifiedTargets:['domain-diemen']}),0);await again.query('COMMIT');}finally{again.release();}
 checks.push('snapshot excludes later-enabled subscriber on event replay');
 const beforeSuperseded=sends.length;
 const sameTime=(await pool.query('SELECT checked_at FROM monitor_runs WHERE id=$1',[run2.runId])).rows[0].checked_at;
 const recheck=await pool.connect();try{await saveRun(recheck,target,await newCollector.check(),sameTime,newCollector);}finally{recheck.release();}
 assert.equal((await dispatchOne(pool,{...options,dailyLimit:100,monthlyLimit:100})).status,'skipped');assert.equal(sends.length,beforeSuperseded);checks.push('same-timestamp unverified healthy check supersedes original production proof');
 const {apiRateLimiter}=await import('../cloud/email-store.js');
 const rate=apiRateLimiter(pool,'fixture-rate-secret-32-characters-long',{perClient:2,global:3});assert.equal(await rate('synthetic-ip-1'),true);assert.equal(await rate('synthetic-ip-1'),true);assert.equal(await rate('synthetic-ip-1'),false);
 const rateRestart=apiRateLimiter(pool,'fixture-rate-secret-32-characters-long',{perClient:2,global:3});assert.equal(await rateRestart('synthetic-ip-2'),true);assert.equal(await rateRestart('synthetic-ip-3'),false);
 assert.equal(JSON.stringify((await pool.query('SELECT subject FROM email_api_limits')).rows).includes('synthetic-ip'),false);checks.push('persistent keyed API client/global limits survive restart without raw IP');
 await seed(pool,configuration({MONITOR_TARGETS:'domain,domain-diemen'}).targets);await store.subscribe(s,'domain');
 for(let i=0;i<24;i++){const proof=await store.verify((await store.challenge(`queue${i}@example.invalid`)).token);await store.subscribe(proof,'domain-diemen');}
 await store.transact(db=>{for(const row of db.subscriptions.filter(v=>v.monitor_id==='domain-diemen'))row.subscribed_at=new Date(Date.now()-1000).toISOString();return null;});
 for(const id of ['domain-diemen','domain']){const selected=configuration({}).targets.find(t=>t.id===id);const parallelRun=await runTarget(pool,selected,{check:async()=>({plans:[{sourceId:'unit_parallel',entityType:'unit',providerListingId:'parallel',roomTypeId:'1106316',name:'Synthetic parallel',status:'available'}],complete_unit_types:['1106316']})},{force:true});
  await pool.query("UPDATE email_event_evidence SET provenance='production',runtime_id='00000000-0000-4000-8000-000000000001' WHERE run_id=$1",[parallelRun.runId]);
  const tx=await pool.connect();try{await tx.query('BEGIN');await enqueueCommittedEvents(tx,{runId:parallelRun.runId,qualifiedTargets:['domain','domain-diemen']});await tx.query('COMMIT');}finally{tx.release();}
 }
 let releaseSlow,markEntered;const entered=new Promise(resolve=>{markEntered=resolve;});
 const parallelOptions={...options,dailyLimit:100,monthlyLimit:100,qualifiedTargets:['domain','domain-diemen'],transport:async(event)=>{if(event.monitor_id==='domain-diemen'){markEntered();await new Promise(resolve=>{releaseSlow=resolve;});}return {status:'accepted',id:'parallel-fixture'};}};
 const slow=dispatchOne(pool,parallelOptions);let timeout;
 try{await Promise.race([entered,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Expected first target dispatch')),2000);})]);clearTimeout(timeout);
  assert.equal((await dispatchOne(pool,parallelOptions)).status,'accepted','Independent target must not wait on slow provider');
 }finally{clearTimeout(timeout);releaseSlow?.();await slow;}
 checks.push('independent target head dispatch bypasses more than20 pending rows of a locked target');
 const {PostgresSubscriptionStore:Store}=await import('../cloud/email-store.js');
 const privacyStore=new Store(pool,{now:()=>Date.now()+31*86400000});await store.unsubscribe(s,sub.subscription_id);await privacyStore.prune();
 assert.equal((await pool.query('SELECT data FROM email_subscription_state')).rows[0].data.subscriptions.find(v=>v.subscription_id===sub.subscription_id).email,null);checks.push('retention removes unsubscribed email and expired tokens');
 console.log(JSON.stringify({checks,passed:checks.length,failed:0,real_mail_calls:0}));
}finally{await endTestPool(pool);await pg.stop().catch(()=>{});await rm(dir,{recursive:true,force:true});}
