// Disposable local PostgreSQL, synthetic observations only. No source/email transport.
import EmbeddedPostgres from 'embedded-postgres';
import {trackTestPool,endTestPool} from './helpers/postgres-cleanup.mjs';
import {prepareTestPostgres} from '../scripts/prepare-test-postgres.mjs';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomBytes} from 'node:crypto';import assert from 'node:assert/strict';
import {poolFor,migrate,seed} from '../cloud/database.js';import {configuration} from '../cloud/config.js';import {saveRun,runTarget} from '../cloud/store.js';
await prepareTestPostgres();
const dir=await mkdtemp(join(tmpdir(),'refresh-pg-')),password=randomBytes(20).toString('hex'),port=Number(process.env.REFRESH_TEST_PG_PORT||55449);
const pg=new EmbeddedPostgres({databaseDir:dir,user:'refreshtest',password,port,persistent:false,postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});let pool;const checks=[];
try{
 await pg.initialise();await pg.start();await pg.createDatabase('refreshtest');const url=`postgresql://refreshtest:${password}@127.0.0.1:${port}/refreshtest`;pool=trackTestPool(poolFor(url));await migrate(pool);
 const targets=configuration({MONITOR_TARGETS:'domain-diemen'}).targets,target=targets.find(t=>t.id==='domain-diemen');await seed(pool,targets);
 const start=Date.now(),plan={sourceId:'unit_refresh',entityType:'unit',providerListingId:'refresh',roomTypeId:'1106316',name:'Synthetic refresh unit',status:'available',rent:'€ 1399'};
 const save=async(result,at)=>{const c=await pool.connect();try{return await saveRun(c,target,result,new Date(at));}finally{c.release();}};
 const state=async()=> (await pool.query('SELECT * FROM monitor_state WHERE target_id=$1',[target.id])).rows[0];
 await save({plans:[plan],complete_unit_types:['1106316']},start);
 const events=Number((await pool.query('SELECT count(*) AS n FROM availability_events')).rows[0].n);
 await save({error:'network',plans:[],retry_after_ms:3600000},start+1000);
 assert.equal(new Date((await state()).next_check_at).getTime(),start+1000+3600000);checks.push('server Retry-After persists as minimum next due');
 await endTestPool(pool);pool=trackTestPool(poolFor(url));
 const skipped=await runTarget(pool,target,{check:()=>assert.fail('persisted deadline must prevent network')});assert.equal(skipped.skipped,'not_due');checks.push('restart honors durable server cooldown');
 await save({partial:true,plans:[{...plan,status:'unavailable',rent:'€ 1'}],complete_unit_types:['1106316']},start+2000);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM availability_events')).rows[0].n),events);
 assert.equal((await pool.query('SELECT data FROM listings WHERE target_id=$1',[target.id])).rows[0].data.availability_status,'available');
 assert.equal((await state()).status,'unverified');checks.push('partial batch never changes prior inventory/history');
 // Simulate next due failures in separate invocations; persisted history grows backoff.
 await save({error:'network',plans:[]},start+3000);
 assert.equal(new Date((await state()).next_check_at).getTime(),start+3000+target.interval*12);checks.push('consecutive failures increase backoff across restart');
 await save({plans:[plan],complete_unit_types:['1106316']},start+4000);
 assert.equal(new Date((await state()).next_check_at).getTime(),start+4000+target.interval);checks.push('successful observation resets backoff');
 await save({error:'network',plans:[]},start+5000);
 assert.equal(new Date((await state()).next_check_at).getTime(),start+5000+target.interval*3);checks.push('new failure after success starts at first delay');
 console.log(JSON.stringify({checks,passed:checks.length,failed:0,real_source_requests:0,real_mail_calls:0}));
}finally{await endTestPool(pool);await pg.stop().catch(()=>{});await rm(dir,{recursive:true,force:true});}
