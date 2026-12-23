import test from 'node:test';
import assert from 'node:assert/strict';
test('email worker defaults off before opening DB or creating transport',async()=>{
 const {runEmailWorker}=await import('../cloud/email-worker.js');
 assert.deepEqual(await runEmailWorker({}, {poolFactory:()=>assert.fail('DB'),transportFactory:()=>assert.fail('mail')}),{status:'disabled'});
});
test('injected collectors never acquire production provenance',async()=>{
 const {transport,isProductionCollector}=await import('../cloud/transport.js');
 const fake=transport({fetcher:()=>assert.fail('No requests')});assert.equal(isProductionCollector(fake),false);
 const real=transport();assert.equal(isProductionCollector(real),true);real.check=async()=>({plans:[]});assert.equal(isProductionCollector(real),false);
 await fake.close();await real.close();
});

test('legacy real availability transport fails closed before network',async()=>{
 const {createEmailTransport}=await import('../scripts/email-relay.mjs');
 const transport=createEmailTransport({apiKey:'fixture',from:'from@example.invalid',to:'to@example.invalid',streamId:'x',ledgerDir:'/tmp/unused-email-ledger'});
 await assert.rejects(transport.send({id:'injected',type:'AVAILABILITY_DETECTED',availability:'available',detectedAt:new Date().toISOString()}),/Legacy availability delivery disabled/);
});
test('real provider qualification cannot be overridden by test options',async()=>{
 const {dispatchOne}=await import('../cloud/email-outbox.js');const {createProviderTransport}=await import('../cloud/email-worker.js');
 await assert.rejects(dispatchOne({connect:()=>assert.fail('No DB')},{enabled:true,qualifiedTargets:['domain'],transport:createProviderTransport({apiKey:'fixture',from:'from@example.invalid'})}),/cannot be overridden/);
});

test('relay budget denial prevents verification provider I/O and real legacy ingress is blocked',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');const {EventEmitter}=await import('node:events');
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'email-budget-relay-'));let calls=0,reservations=0;
 const config={apiKey:'fixture',from:'from@example.invalid',streamId:'fixture',extensionId:'a'.repeat(32),ledgerDir:dir};
 const invoke=(server,url,body={},origin='http://127.0.0.1:8765')=>new Promise(resolve=>{const req=new EventEmitter();Object.assign(req,{url,method:'POST',headers:{host:'127.0.0.1:8767',origin},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}});let status;server.emit('request',req,{setHeader(){},writeHead(code){status=code;},end(text){resolve({status,body:JSON.parse(text)});}});});
 const fixture=createRelay({...config,fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({id:'fixture'})};},reserveVerification:async()=>{reservations++;return false;}});
 const real=createRelay(config);
 try{assert.equal((await invoke(fixture,'/request-verification',{email:'budget@example.invalid'})).status,429);assert.equal(reservations,1);assert.equal(calls,0);
 assert.equal((await invoke(real,'/email',{id:'forged'},`chrome-extension://${'a'.repeat(32)}`)).status,403);
 assert.equal((await invoke(real,'/request-verification',{email:'disabled@example.invalid'})).status,503);
 }finally{fixture.close();real.close();await rm(dir,{recursive:true,force:true});}
});

test('standalone relay cannot enable real verification without a persistent budget reservation',async()=>{
 const {createRelay}=await import('../scripts/email-relay.mjs');
 const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'email-no-reservation-'));
 try{assert.throws(()=>createRelay({apiKey:'fixture',from:'from@example.invalid',streamId:'fixture',extensionId:'a'.repeat(32),ledgerDir:dir,verificationEnabled:true}),/persistent.*budget/i);}
 finally{await rm(dir,{recursive:true,force:true});}
});

test('hourly privacy maintenance runs without restart and stops cleanly',async()=>{
 const {startEmailMaintenance}=await import('../cloud/email-store.js');let tick,cleared=false,runs=0;
 assert.equal(typeof startEmailMaintenance,'function');
 const stop=await startEmailMaintenance({prune:async()=>{runs++;}},{setIntervalFn:(fn,ms)=>{assert.equal(ms,3600000);tick=fn;return {unref(){}};},clearIntervalFn:()=>{cleared=true;}});
 assert.equal(runs,1);await tick();assert.equal(runs,2);await stop();assert.equal(cleared,true);await tick();assert.equal(runs,2);
});
