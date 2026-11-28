import test from 'node:test';import assert from 'node:assert/strict';
test('runtime provenance requires an explicit valid database-owned identity',async()=>{
 const {readRuntimeProvenance,assertRuntimeProvenance}=await import('../cloud/runtime-provenance.js');
 assert.equal(await readRuntimeProvenance({query:async()=>({rows:[]})}),null);
 await assert.rejects(assertRuntimeProvenance({query:()=>assert.fail('No DB for invalid expectation')},{mode:'production',runtimeId:'client-verified'}),/identity/);
 const pool={query:async()=>({rows:[{runtime_id:'00000000-0000-4000-8000-000000000001',mode:'private-pilot'}]})};
 await assert.rejects(assertRuntimeProvenance(pool,{mode:'production',runtimeId:'00000000-0000-4000-8000-000000000001'}),/mismatch/);
});
test('pilot email worker never creates a real mail transport',async()=>{
 const {runEmailWorker}=await import('../cloud/email-worker.js');
 assert.deepEqual(await runEmailWorker({EMAIL_SEND_ENABLED:'true',EMAIL_RUNTIME_MODE:'private-pilot'},{poolFactory:()=>assert.fail('No production DB'),transportFactory:()=>assert.fail('No mail')}),{status:'disabled',reason:'private-pilot'});
});
test('HTTPS API stays off and rejects pilot verification before DB or TLS reads',async()=>{
 const {startSubscriptionAPI}=await import('../cloud/email-api.js');
 const deps={poolFactory:()=>assert.fail('No DB'),readTLS:()=>assert.fail('No certificate read')};
 assert.deepEqual(await startSubscriptionAPI({},deps),{status:'disabled'});
 const config={EMAIL_API_ENABLED:'true',EMAIL_RUNTIME_ID:'00000000-0000-4000-8000-000000000001',EMAIL_RUNTIME_MODE:'private-pilot',EMAIL_PUBLIC_ORIGIN:'https://alerts.example.invalid',EMAIL_ALLOWED_ORIGINS:'https://alerts.example.invalid',EMAIL_TLS_CERT_FILE:'/nonexistent-fixture-cert',EMAIL_TLS_KEY_FILE:'/nonexistent-fixture-key',EMAIL_API_RATE_SECRET:'fixture-rate-key-32-characters-long',EMAIL_VERIFICATION_ENABLED:'true'};
 await assert.rejects(startSubscriptionAPI(config,deps),/Private pilot/);
});
test('a private-pilot acquisition cannot run against an actual production database',async()=>{
 const {runTarget}=await import('../cloud/store.js');let collected=false;
 const client={async query(sql){if(sql.includes('pg_try_advisory_lock'))return {rows:[{locked:true}]};if(sql.includes('SELECT enabled,next_check_at'))return {rows:[{enabled:true,next_check_at:null}]};if(sql.includes('SELECT runtime_id,mode'))return {rows:[{runtime_id:'00000000-0000-4000-8000-000000000001',mode:'production'}]};return {rows:[]};},release(){}};
 await assert.rejects(runTarget({connect:async()=>client},{id:'domain'},{check:async()=>{collected=true;throw Error('must not collect');}},{requiredRuntimeMode:'private-pilot'}),/runtime mode mismatch/);assert.equal(collected,false);
});
test('scheduled runtime mismatch rejects before migration, seed or collection',async()=>{
 const {runScheduled}=await import('../cloud/scheduled.js');let mutations=0,collection=0;
 const lock={async query(sql){if(sql.includes('pg_try_advisory_lock'))return {rows:[{locked:true}]};if(sql.includes('SELECT runtime_id,mode'))return {rows:[{runtime_id:'00000000-0000-4000-8000-000000000001',mode:'production'}]};if(sql.includes('pg_advisory_unlock'))return {rows:[]};mutations++;throw Error('Unexpected migration or seed');},release(){}};
 const pool={connect:async()=>lock};
 await assert.rejects(runScheduled({pool,targets:[{id:'domain',enabled:true}],collector:{check:()=>{collection++;}},signal:new AbortController().signal,requiredRuntimeMode:'private-pilot'}),/runtime mode mismatch/);
 assert.equal(mutations,0);assert.equal(collection,0);
});
