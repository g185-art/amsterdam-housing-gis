import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {sample,report} from '../deploy/cloud-computer/coverage.mjs';
import {build} from '../deploy/cloud-computer/ourdomain-build.mjs';
import {reservePreview} from '../cloud/solo-budget.js';
import {openSoloStore} from '../cloud/solo-store.js';
import {dispatchAlert,ingest} from '../cloud/extension-alerts.js';

const start=Date.UTC(2026,10,1),slot=300000;
function envelope(now){
 const snapshot=websiteFixture(now);
 const m=snapshot.monitorStatus.find(m=>m.monitor_id==='domain-diemen');
 m.status='VERIFIED';
 for(const l of snapshot.listings.filter(l=>l.monitor_id===m.monitor_id))l.observation_fresh=true;
 return {snapshot,exportedAt:new Date(now).toISOString()};
}
test('coverage uses original checks across restarts and counts downtime',()=>{
 const e=envelope(start);
 let state=sample({},e,start);
 state=sample(JSON.parse(JSON.stringify(state)),{...e,exportedAt:new Date(start+slot).toISOString()},start+slot);
 assert.equal(report(state,start+slot).healthy,false);
 state=sample(state,envelope(start+slot*3),start+slot*3);
 assert.equal(report(state,start+slot*3).sources[0].missed,2);
 assert.throws(()=>sample(state,e,start+slot*4));
 const end=report(state,start+slot*864);
 assert.equal(end.completed,864);assert.equal(end.meetsCoverage,false);
 assert.equal(end.sources[1].covered,2);
});
test('a full window requires both buildings and fresh evidence',()=>{
 let state={start};
 for(let i=0;i<864;i++){
  const at=start+i*slot+240000;
  const e=envelope(at);
  if(i<44)e.snapshot.monitorStatus.find(m=>m.monitor_id==='domain-diemen').status='ERROR';
  state=sample(state,e,at);

 }
 const r=report(state,start+864*slot);
 assert.equal(r.healthy,true);assert.equal(r.meetsCoverage,false);
 assert.equal(r.sources[0].covered,864);assert.equal(r.sources[1].missed,44);
});
test('preview attempts share UTC limits and keep verification capacity',()=>{
 const db={};
 for(let i=0;i<70;i++)assert.ok(reservePreview(db,start,'alert'));
 assert.equal(reservePreview(db,start,'alert'),false);
 for(let i=0;i<10;i++)assert.ok(reservePreview(db,start,'verification'));
 assert.equal(reservePreview(db,start,'verification'),false);
 db.previewBudget.monthly=2400;
 assert.equal(reservePreview(db,start+86400000,'verification'),false);
 assert.ok(reservePreview(db,Date.UTC(2026,11,1),'alert'));
 assert.throws(()=>reservePreview(db,start,'alert'));
});
async function temp(t){
 const dir=await mkdtemp(join(tmpdir(),'ahi02-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));return dir;
}
test('SQLite exhaustion survives restart and never calls delivery',async t=>{
 const dir=await temp(t);
 let store=openSoloStore(dir);
 const session=await store.verify((await store.challenge('test@example.invalid')).token);
 await store.subscribe(session,'domain');
 await ingest(store,websiteFixture());
 await store.transact(db=>{for(let i=0;i<70;i++)reservePreview(db,store.now(),'alert');});
 await store.close();store=openSoloStore(dir);
 try{
  assert.equal(await dispatchAlert(store,()=>assert.fail(),reservePreview),'budget_exhausted');
  assert.equal(await dispatchAlert(store,()=>assert.fail(),reservePreview),'idle');
 }finally{await store.close();}
});
test('dedicated build narrows permissions and refuses an existing destination',async t=>{
 const dir=join(await temp(t),'extension');
 await build(dir);await build(dir,true);
 await assert.rejects(build(join(process.cwd(),'outputs/Amsterdam-Housing-Watch'),true),/OurDomain-only/);
 await assert.rejects(build(dir),/EEXIST/);
 const m=JSON.parse(await readFile(join(dir,'manifest.json')));
 assert.equal(m.host_permissions.length,3);
 const matches=m.content_scripts.flatMap(s=>s.matches);
 assert.equal(new Set(matches).size,3);
 // The local bridge and website-status scripts intentionally share the localhost match.
 assert.equal(matches.filter(url=>url==='http://127.0.0.1/*').length,2);
 assert.equal(matches.filter(url=>url!=='http://127.0.0.1/*').length,2);
 assert.ok(m.content_scripts.some(s=>s.js.includes('local-bridge-content.js')&&s.matches.length===1&&s.matches[0]==='http://127.0.0.1/*'));
 assert.ok(m.content_scripts.some(s=>s.js.includes('website-status.js')&&s.matches.length===1&&s.matches[0]==='http://127.0.0.1/*'));
 assert.doesNotMatch(JSON.stringify(m),/xiorstudenthousing|studentexperience.com|ourcampus-amsterdam/);
});
test('95 percent is inclusive at 821 slots and a stopped sampler goes unhealthy',()=>{
 const now=start+864*slot;
 const state={start,sampled:now,ourDomain:{}};
 for(const id of ['domain','domain-diemen'])state.ourDomain[id]={
  slots:Array.from({length:821},(_,i)=>i),status:'ok',expires:now+180000
 };
 assert.equal(report(state,now).meetsCoverage,true);
 assert.equal(report(state,now+121000).meetsCoverage,false);
});
test('an observation after export cannot update lastValid',()=>{
 const state=sample({},envelope(start),start);
 const e=envelope(start+slot);
 e.exportedAt=new Date(start+slot-1).toISOString();
 assert.throws(()=>sample(state,e,start+slot),/Observation after export/);
 assert.equal(state.ourDomain.domain.lastValid,start);
});
