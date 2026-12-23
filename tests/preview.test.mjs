import test from 'node:test';
import assert from 'node:assert/strict';
import {signal} from '../scripts/preview.mjs';
test('partial card stays isolated, expires by observation and cannot export private fields',()=>{
 const now=900000,h={term:'2576',remaining:1,observedAt:now,extra:'private'};
 const row={phase:'degraded',error:'partial',check:now,load:now-5000,hints:[h]};
 assert.deepEqual(signal(row,now),{observedAt:now,remaining:1});
 for(const bad of [{phase:'paused'},{error:'closed'},{http:403},{check:now+1},{load:null},{hints:[]},{hints:[{...h,remaining:0}]},{hints:[h,h]}])
  assert.equal(signal({...row,...bad},now),null);
 assert.equal(signal(row,now+300000),null);
 assert.equal(signal(row,now-1),null);
});
