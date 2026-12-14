import test from 'node:test';
import assert from 'node:assert/strict';
import {localObservations} from '../outputs/Amsterdam-Housing-Watch/local-bridge.js';
const now=900000;
const base={name:'Studio',status:'available',checkedAt:now-1,academicTermId:'42',bookingUrl:'private'};
const site={tabId:1,lastChecked:now-2,lastGood:now,diagnostics:{status:'monitor_unverified'},historyError:'storage full',
 plans:{base,room:{...base,name:'Studio #1',entityType:'unit'},missing:{...base,evidence:'条目未包含在当前响应中；'},old:{...base,checkedAt:now-20000}}};
const read=(fields={},enabled=true)=>localObservations({enabled,sites:{domain:{...site,...fields}}},now)[0];
test('distinguish term and unit observations from omitted and historical rows',()=>{
 const r=read();assert.equal(r.items.length,2);assert.equal(r.items[1].unit,true);assert.equal(r.items[0].term,'42');
 assert.equal(r.status,'watchPartial');assert.ok(r.historyError);assert.equal(r.items[0].review,false);
 assert.ok(!JSON.stringify(r).includes('private'));
});
test('closed, failed, stale and future records produce no current sample',()=>{
 for(const input of [{paused:true},{errorType:'network'},{tabId:null},{lastChecked:1},{lastGood:now+1},{failures:1}])
  assert.deepEqual(read(input).items,[]);
 assert.equal(read({},false).status,'localStopped');
});
