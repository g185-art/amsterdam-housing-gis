import {transport} from '../cloud/transport.js';
import {snapshotPublisher} from '../cloud/snapshot-publisher.js';
import edge from '../edge/worker.mjs';
import {buildingAvailability} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
import {runScheduled, runScheduledFromEnvironment} from '../cloud/scheduled.js';
import {openPilotWindow} from '../cloud/pilot-window.js';
import {provisionRuntimeProvenance} from '../cloud/runtime-provenance.js';
// Isolated real PostgreSQL integration, never connects to an existing user database.
import EmbeddedPostgres from 'embedded-postgres';import {randomBytes} from 'node:crypto';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
import {readCloudV0} from '../cloud/v0.js';
import {configuration} from '../cloud/config.js';import {poolFor,migrate,seed} from '../cloud/database.js';import {runTarget} from '../cloud/store.js';import {createAPI} from '../cloud/api.js';import {setTimeout as sleep} from 'node:timers/promises';
const directory=await fs.mkdtemp(path.join(os.tmpdir(),'housing-pg-test-')),password=randomBytes(18).toString('hex'),port=Number(process.env.TEST_PG_PORT || 55439);
const pg=new EmbeddedPostgres({databaseDir:directory,user:'housingtest',password,port,persistent:false,postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
let pool,server,liveServer,child;const report={chrome_api_present:typeof globalThis.chrome!=='undefined',checks:[]};
try{await pg.initialise();await pg.start();await pg.createDatabase('housingtest');const url=`postgresql://housingtest:${password}@127.0.0.1:${port}/housingtest`;pool=poolFor(url);await migrate(pool);await seed(pool,configuration({MONITOR_TARGETS:'domain-diemen'}).targets);
 const target=configuration({}).targets.find(t=>t.id==='domain-diemen'),plan={sourceId:'unit_123',entityType:'unit',providerListingId:'123',roomTypeId:'1106316',name:'Synthetic test unit',status:'available',rent:'€ 1399',availableDate:'2026-10-01'};
 let result={plans:[plan],complete_unit_types:['1106316']};const collector={check:async()=>structuredClone(result)};
 await runTarget(pool,target,collector,{force:true});const count=async table=>Number((await pool.query('SELECT count(*) AS n FROM '+table)).rows[0].n);
 assert.equal(await count('listings'),1);const events=await count('availability_events');
 await pool.end();pool=poolFor(url);await runTarget(pool,target,collector,{force:true});assert.equal(await count('listings'),1);assert.equal(await count('availability_events'),events);report.checks.push('restart_stable_identity_and_event_dedup');
 const locked=await pool.connect();await locked.query('SELECT pg_advisory_lock(hashtext($1))',['housing-monitor:'+target.id]);assert.equal((await runTarget(pool,target,collector,{force:true})).skipped,'locked');await locked.query('SELECT pg_advisory_unlock(hashtext($1))',['housing-monitor:'+target.id]);locked.release();report.checks.push('duplicate_worker_lock');
 server=createAPI(pool);await new Promise(r=>server.listen(0,'127.0.0.1',r));const api='http://127.0.0.1:'+server.address().port;
 const v0Response=await fetch(api+'/api/v0');assert.equal(v0Response.status,200);const v0=await v0Response.json();assert.equal(v0.contractVersion,'0');assert.equal(v0.monitorStatus.length,5);assert.ok(v0.listings.every(l=>!l.current_available));assert.equal(new Set(v0.history.map(e=>e.event_id)).size,v0.history.length);report.checks.push('complete_V0_PostgreSQL_projection');
 let response=await (await fetch(api+'/api/availability')).json();assert.equal(response.listings.length,1);assert.equal(response.coverage_verified,true);
 for(const error of ['network','structure']){result={error,plans:[]};await runTarget(pool,target,collector,{force:true});response=await (await fetch(api+'/api/availability')).json();assert.equal(response.coverage_verified,false);assert.equal(response.targets.find(t=>t.target_id===target.id).status,error==='network'?'network_error':'parser_error');assert.equal(await count('listings'),1);}
 report.checks.push('API_failure_is_not_zero_inventory');
 result={plans:[{...plan,rent:'€ 1400',availableDate:'2026-10-02'}],complete_unit_types:['1106316']};await runTarget(pool,target,collector,{force:true});
 const types=(await pool.query('SELECT type FROM availability_events')).rows.map(r=>r.type);assert.ok(types.includes('PRICE_CHANGED'));assert.ok(types.includes('AVAILABILITY_DATE_CHANGED'));
 result={plans:[{sourceId:'1106316',name:'Synthetic type',status:'unavailable',rent:''}],complete_unit_types:['1106316']};await runTarget(pool,target,collector,{force:true});assert.ok((await pool.query("SELECT 1 FROM availability_events WHERE type='BECAME_UNAVAILABLE'")).rowCount);report.checks.push('price_date_and_removal_events');
 assert.equal((await fetch(api+'/api/buildings')).status,200);assert.equal((await fetch(api+'/api/buildings/domain-diemen')).status,200);assert.equal((await fetch(api+'/api/health')).status,200);report.checks.push('PostgreSQL_API_routes');
 // Start the real worker twice against the disposable DB with collection disabled.
 for(let round=0;round<2;round++){
  const env={...process.env,DATABASE_URL:url,MONITOR_TARGETS:''};
  if(round===1)delete env.MONITOR_TARGETS;
  child=spawn(process.execPath,['cloud/worker.js'],{env,stdio:['ignore','pipe','pipe']});
  let output='';
  child.stdout.on('data',data=>{output+=data;});
  for(let attempt=0;attempt<100&&!output.includes('worker_started')&&child.exitCode===null;attempt++)await sleep(50);
  assert.match(output,/"enabled":\[\]/,'Worker must start with collection disabled');
  const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));
  child.kill('SIGTERM');
  const result=await Promise.race([exited,sleep(5000,null,{ref:false})]);
  assert.deepEqual(result,{code:0,signal:null},'Worker did not shut down gracefully');
  child=null;
 }
 assert.ok(await count('availability_events')>0);
 report.checks.push('disabled_worker_start_restart_and_graceful_shutdown');
 const scheduledTargets=configuration({MONITOR_TARGETS:'domain-diemen'}).targets;
 const scheduledEvidence=[],scheduledTimings=[];
 const scheduleOptions={pool,targets:scheduledTargets,collector,
  signal:AbortSignal.timeout(15000),maxRequests:1,log:line=>{const event=JSON.parse(line);if(event.event==='scheduled_run_completed')scheduledTimings.push(event);},
  publish:async snapshot=>scheduledEvidence.push(snapshot)};
 await pool.query("UPDATE monitor_state SET next_check_at=NULL WHERE target_id='domain-diemen'");
 const scheduledBefore=await count('monitor_runs');
 const firstScheduled=await runScheduled(scheduleOptions);
 assert.equal(firstScheduled.published,true);
 await runScheduled(scheduleOptions);
 assert.equal(await count('monitor_runs'),scheduledBefore+1);
 assert.equal(scheduledEvidence.length,2);
 assert.equal(scheduledEvidence[0].contractVersion,'0');
 assert.deepEqual(scheduledEvidence[0].history,scheduledEvidence[1].history);
 report.checks.push('scheduled_run_persists_and_respects_due_time_across_invocations');
 report.scheduled_timings=scheduledTimings;
 // Route a synthetic source through the real parser, persistence, publisher and public reader.
 const minervaTargets=configuration({MONITOR_TARGETS:'student-experience'}).targets;
 const minerva=minervaTargets.find(t=>t.enabled);
 const source=minerva.adapter.url;
 let requestCount=0, snapshotBody;
 const fixtureCollector=transport({fetcher:async requestUrl=>{
  assert.equal(requestUrl,source); requestCount++;
  return new Response(`<form id="filterForm"><select id="shortstay-location">
   <option selected value="2">Amsterdam Minervahaven</option></select></form>
   <a class="studio" href="/studio-types/11?academicTermId=1646">
   <span class="studio-title-location">Amsterdam Minervahaven</span>
   <span class="studio-title-type">Synthetic studio</span>
   <span class="button">I want this studio</span></a>`);
 }});
 const observationsBefore=await count('availability_observations');
 await provisionRuntimeProvenance(pool,{runtimeId:'e7c40920-02c0-4a73-b9b0-27473c4604b6',mode:'private-pilot'});
 const pilot=await runScheduledFromEnvironment({
  MONITOR_RUN_MODE:'private-pilot',PILOT_DATABASE_URL:url,MONITOR_TARGETS:minerva.id,
  LIVE_MONITORING_APPROVED:'true',MONITOR_APPROVED_URLS:source,
  PILOT_APPROVAL_STARTS_AT:new Date(Date.now()-60000).toISOString(),STUDENT_EXPERIENCE_INTERVAL_SECONDS:'1800',
  MONITOR_APPROVAL_EXPIRES_AT:new Date(Date.now()+60000).toISOString(),MONITOR_REQUEST_LIMIT:'1'
 },{collectorFactory:()=>fixtureCollector,fetcher:()=>assert.fail('Private pilot attempted KV write'),
  runJob:options=>runScheduled({...options,log:()=>{}})});
 assert.equal(pilot.published,false);
 const gate = await openPilotWindow(pool, {start:new Date(Date.now()-60000),end:new Date(Date.now()+60000),url:source});
 assert.equal(await gate.reserve(),undefined,'cross-window spacing still applies');
 const {rows:[attempt]}=await pool.query('SELECT completed_healthy FROM private_pilot_attempts');
 assert.equal(attempt.completed_healthy,true,'reservation completed only after a persisted healthy result');
 await pool.query("UPDATE private_pilot_attempts SET attempted_at=now()-interval '105 minutes'");
 const testWindow={start:new Date(Date.now()-110*60000),end:new Date(Date.now()+60000),url:source};
 const capped=await openPilotWindow(pool,testWindow);
 for(const age of [95,65,35]){
  const reserved=await capped.reserve();
  assert.ok(reserved);
  await capped.complete(reserved);
  await pool.query("UPDATE private_pilot_attempts SET attempted_at=now()-make_interval(mins => $2) WHERE attempted_at=$1",
   [reserved.attempted_at,age]);
 }
 assert.equal(await capped.reserve(),undefined,'fourth attempt must be blocked after spacing has passed');
 const recoveryWindow={...testWindow,start:new Date(Date.now()-45*60000)};
 const recovery=await openPilotWindow(pool,recoveryWindow);
 const interrupted=await recovery.reserve();
 assert.ok(interrupted);
 await pool.query("UPDATE private_pilot_attempts SET attempted_at=now()-interval '31 minutes' WHERE attempted_at=$1",[interrupted.attempted_at]);
 assert.equal(await recovery.reserve(),undefined,'interrupted reservation stops the rest of its window');
 const expired=await openPilotWindow(pool,{...recoveryWindow,end:new Date(Date.now()-1000)});
 assert.equal(await expired.reserve(),undefined,'expired window cannot reserve');
 report.checks.push('private_pilot_durable_spacing_attempt_cap_and_interruption');
 assert.equal(await count('availability_observations'),observationsBefore+1);
 assert.equal(snapshotBody,undefined);
 // Explicit offline fixture handoff to exercise KV and the edge reader separately.
 const fixtureSnapshot=await readCloudV0(pool);
 const fixturePublisher=snapshotPublisher({CF_ACCOUNT_ID:'a'.repeat(32),CF_KV_NAMESPACE_ID:'b'.repeat(32),CF_KV_WRITE_TOKEN:'fixture'},
  async (_url,options)=>{snapshotBody=options.body;return Response.json({success:true});},
  {mode:'production',approvedTargets:fixtureSnapshot.monitorStatus.map(m=>m.monitor_id),
   approvedBuildings:fixtureSnapshot.buildings.map(b=>b.building_id),publicationExpires:Date.now()+60000});
 await fixturePublisher(fixtureSnapshot,AbortSignal.timeout(15000));
 const edgeResponse=await edge.fetch(new Request('https://example.test/api/v0'),{PUBLIC_SNAPSHOT:{get:async()=>snapshotBody}});
 const published=JSON.parse(snapshotBody);
 assert.equal(requestCount,1);
 assert.equal(edgeResponse.status,503); // Private historical data is excluded from the public feed.
 assert.equal(published.monitorStatus.find(row=>row.monitor_id===minerva.id).status,'EXPERIMENTAL');
 assert.ok(published.history.some(row=>row.monitor_id===minerva.id));
 assert.equal(buildingAvailability(published,'se-minervahaven').kind,'unverified');
 report.checks.push('minervahaven_fixture_to_postgres_history_kv_private_only');

 if(process.env.CLOUD_LIVE_SMOKE==='1'){
 await pg.createDatabase('housinglive');const liveAddress=new URL(url);liveAddress.pathname='/housinglive';const liveURL=liveAddress.href,livePool=poolFor(liveURL);
 try{for(let round=0;round<2;round++){
 const baseline=round?(await livePool.query('SELECT count(*)::int AS n FROM monitor_runs')).rows[0].n:0;
 child=spawn(process.execPath,['cloud/worker.js'],{env:{...process.env,DATABASE_URL:liveURL,MONITOR_TARGETS:'student-experience'},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
 let run;for(let i=0;i<70;i++){await sleep(1000);try{const r=await livePool.query('SELECT status FROM monitor_runs ORDER BY checked_at DESC LIMIT 1');if(r.rowCount&&(await livePool.query('SELECT count(*)::int AS n FROM monitor_runs')).rows[0].n>baseline){run=r.rows[0];break;}}catch{}if(child.exitCode!==null)break;}
 assert.ok(run,'Worker did not persist a live check: '+output);assert.equal(child.exitCode,null);if(!liveServer){liveServer=createAPI(livePool);await new Promise(r=>liveServer.listen(0,'127.0.0.1',r));}const liveStatus=await (await fetch('http://127.0.0.1:'+liveServer.address().port+'/api/monitor/status')).json();assert.equal(liveStatus.targets.find(t=>t.target_id==='student-experience').status,run.status);report.checks.push('independent_live_worker_round_'+round+':'+run.status);
 child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));child=null;
 if(round===0)await livePool.query('UPDATE monitor_state SET next_check_at=now()');
 }
 report.live_runs=(await livePool.query('SELECT target_id,status,checked_at FROM monitor_runs ORDER BY checked_at')).rows;
 }finally{if(liveServer)await new Promise(r=>liveServer.close(r));liveServer=null;await livePool.end();}
 }
 console.log(JSON.stringify(report,null,2));
}finally{child?.kill('SIGTERM');if(server)await new Promise(r=>server.close(r));await pool?.end();await pg.stop();}
