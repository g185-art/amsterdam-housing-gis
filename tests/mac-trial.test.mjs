import test from 'node:test';
import assert from 'node:assert/strict';
import {allowed,running} from '../deploy/cloud-computer/mac-trial.mjs';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
test('Mac run has a hard wall-clock end, with no extension on rollback',()=>{
 const t=Date.now(),end=t+72*3600000;
 assert.equal(running(t,t),true);
 assert.equal(running(t,end-1),true);
 for(const n of [t-1,end,end+1])assert.equal(running(t,n),false);
});
test('only two read-only navigations and matching public unit requests',()=>{
 for(const id of ['domain','domain-diemen']){
  const u=TARGETS[id].applicationUrl;
  assert.ok(allowed(u,'GET','document',1,2));
  assert.ok(allowed(new URL('availableunits.aspx?floorPlans=12',u),'GET','fetch',1,2));
  assert.equal(allowed(u,'GET','document',2,2),false);
  assert.equal(allowed(u,'POST','document',1,2),false);
  assert.equal(allowed(new URL('guestlogin.aspx',u),'GET','document',1,2),false);
  assert.equal(allowed(new URL('apply.aspx',u),'POST','fetch',1,2),false);
 }
 assert.equal(allowed(TARGETS['student-experience'].applicationUrl,'GET','document',1,2),false);
 assert.ok(allowed('http://127.0.0.1:8766/ingest','POST','fetch',1,2));
 assert.equal(allowed('http://127.0.0.1:8766/other','POST','fetch',1,2),false);
});
import {restriction,atStop} from '../deploy/cloud-computer/mac-trial.mjs';
import {websiteFixture} from './helpers/website-fixture.mjs';
test('denials identify only the target, HTTP status and resource class',()=>{
 for(const code of [401,403,429]){
  assert.deepEqual(restriction(TARGETS['domain-diemen'].applicationUrl+'?private=hidden',code,'document'),
   {target:'domain-diemen',code,kind:'document'});
 }
 assert.equal(restriction(TARGETS.domain.applicationUrl,200,'document'),null);
 assert.equal(restriction('https://example.org/',403,'fetch'),null);
});
test('terminal measurement includes an export received between samples, preserving partial failure',()=>{
 const start=Date.now()-10000,now=start+9000;
 const e={exportedAt:new Date(now).toISOString(),snapshot:websiteFixture(now-1)};
 const r=atStop({start,sampled:start,error:'missing'},e,now);
 assert.equal(r.summary.sources[0].lastValid,new Date(now-1).toISOString());
 assert.equal(r.summary.sources[1].lastValid,null);
 assert.equal(r.summary.meetsCoverage,false);
 assert.equal(r.summary.error,undefined);
 const failed=atStop(r.state,null,now+1000);
 assert.equal(failed.summary.sources[0].lastValid,r.summary.sources[0].lastValid);
 assert.equal(failed.summary.healthy,false);
});
import {campaignClock,finalize} from '../deploy/cloud-computer/mac-trial.mjs';
test('mid-run rollback latches a stop and a monotonic deadline bounds a slow clock',()=>{
 const t=Date.now(),h=3600000,clock=campaignClock(t,0);
 assert.equal(clock(t+60*h,60*h),null);
 assert.equal(clock(t+h,60*h+1),'clock_error');
 assert.equal(clock(t+61*h,61*h),'clock_error');
 assert.equal(campaignClock(t,0)(t+71*h,72*h),'finished');
});
test('a failed terminal write still releases session resources',async()=>{
 let closed=false;
 assert.equal(await finalize(()=>{throw Error('ENOSPC');},async()=>{closed=true;}),false);
 assert.ok(closed);
});
