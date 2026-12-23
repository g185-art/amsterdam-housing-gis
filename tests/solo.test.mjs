import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SoloStore,openSoloStore} from '../cloud/solo-store.js';
import {preview} from '../cloud/mail-preview.js';
import {ingest,dispatchAlert} from '../cloud/extension-alerts.js';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {recordChecks} from '../cloud/ourdomain-health.js';

async function temporary(t){
 const dir=await mkdtemp(join(tmpdir(),'ahi-solo-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));return dir;
}
test('SQLite rolls back a failed update and resumes one pending preview after restart',async t=>{
 const dir=await temporary(t),file=join(dir,'alpha.sqlite');
 let store=openSoloStore(dir);
 assert.ok(store instanceof SoloStore);
 await assert.rejects(store.transact(db=>{db.version=3;throw Error('rollback');}));
 const session=await store.verify((await store.challenge('student@example.invalid')).token);
 await store.subscribe(session,'domain');
 const sample=websiteFixture();
 await ingest(store,sample);
 await store.close();
 store=openSoloStore(dir);
 try{
  let key;
  assert.equal(await dispatchAlert(store,(event,recipient,id)=>{key=id;return preview(dir,event,id);}), 'simulated');
  const draft=await readFile(join(dir,key+'.eml'),'utf8');
  assert.doesNotMatch(draft,/student@|^To:|#verify=/mi);
  assert.match(Buffer.from(draft.split('\r\n\r\n')[1],'base64').toString(),/SIMULATION ONLY/);
  await ingest(store,sample);
  assert.equal(await dispatchAlert(store,()=>assert.fail()),'idle');
 }finally{await store.close();}
});
test('legacy state is never replaced on startup',async t=>{
 const dir=await temporary(t);
 await writeFile(join(dir,'state.json'),'{}');
 assert.equal(openSoloStore(dir) instanceof SoloStore,false);
 await writeFile(join(dir,'alpha.sqlite'),'');
 assert.throws(()=>openSoloStore(dir),/Ambiguous/);
});
test('South East and Diemen track distinct timestamps, replay, gaps and stale checks separately',()=>{
 const db={},now=Date.now();
 const sample=at=>{
  const s=websiteFixture(at);
  const m=s.monitorStatus.find(m=>m.monitor_id==='domain-diemen');
  m.status='VERIFIED';
  for(const l of s.listings.filter(l=>l.monitor_id===m.monitor_id))l.observation_fresh=true;
  return s;
 };
 recordChecks(db,sample(now),now);
 recordChecks(db,sample(now),now+1000);
 for(const row of Object.values(db.ourDomain)){assert.equal(row.checks,1);assert.equal(row.valid,1);}
 const next=sample(now+120000);
 next.monitorStatus.find(m=>m.monitor_id==='domain-diemen').status='ERROR';
 recordChecks(db,next,now+120000);
 assert.equal(db.ourDomain.domain.valid,2);
 assert.equal(db.ourDomain['domain-diemen'].valid,1);
 assert.equal(db.ourDomain.domain.maxGapMs,120000);
 recordChecks(db,next,now+400000);
 assert.equal(db.ourDomain.domain.status,'stale');
 assert.throws(()=>recordChecks(db,sample(now),now+400000),/Older/);
});
