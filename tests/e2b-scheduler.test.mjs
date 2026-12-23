import test from 'node:test';
import assert from 'node:assert/strict';
import {triggerNodeCheck} from '../edge/e2b-scheduler.mjs';

test('cron bridge sends a pinned non-merging GitHub deployment and stores its receipt',async()=>{
 const slot=Math.floor(Date.now()/60000)*60000;
 let receipt;
 const env={E2B_SLOTS:JSON.stringify([slot,slot+60000]),E2B_SHA:'a'.repeat(40),
  GITHUB_DEPLOYMENTS_TOKEN:'fixture',
  EVIDENCE:{put:async (key,value)=>{receipt=[key,JSON.parse(value)];}}};
 let attempts=0;
 const fetcher=async(url,options)=>{
  attempts++;
  assert.match(url,/\/amsterdam-housing-gis\/deployments$/);
  assert.equal(options.redirect,'manual');
  const payload=JSON.parse(options.body);
  assert.equal(payload.ref,env.E2B_SHA);
  assert.equal(payload.auto_merge,false);
  assert.equal(payload.payload.slot,1);
  return Response.json({id:982},{status:201});
 };
 await triggerNodeCheck({scheduledTime:slot-60000},env,fetcher);
 assert.equal(attempts,0);
 await triggerNodeCheck({scheduledTime:slot+1234,noRetry(){}},env,fetcher);
 assert.equal(attempts,1);
 assert.deepEqual(receipt,['e2b-deployment-1',{deployment_id:982,slot:1,scheduled_at:new Date(slot).toISOString()}]);
});
