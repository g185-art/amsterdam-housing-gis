import test from 'node:test';
import assert from 'node:assert/strict';
import {SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
import {dailyMaintenance,dayOf,nextMidnight,retainDay,DAILY} from '../outputs/Amsterdam-Housing-Watch/history/retention.js';
const yesterday='2026-12-13T22:59:00.000Z', today='2026-12-13T23:00:00.000Z';
function sample(h,at,status='available'){
  const listings=status?[SITES.domain.normalize({sourceId:'1',name:'Sample',status,rent:'€ 600'},at)]:[];
  return reduceObservation(h,{provider:'domain',track_catalog:true,observed_at:at,listings,error:status?null:'offline'});
}
const old=sample(emptyHistory('domain'),yesterday).state;
test('Amsterdam midnight switches UTC offsets on both DST transitions',()=>{
  for(const [start,hours] of [['2026-03-28T23:00Z',23],['2026-10-24T22:00Z',25]]){
    const now=Date.parse(start);
    assert.equal(nextMidnight(now)-now,hours*3600000);
  }
  assert.notEqual(dayOf(today),dayOf(yesterday));
});
test('midnight removes stale inventory without fabricating a new alert or losing sold/return',()=>{
  const clean=retainDay(old,dayOf(today));
  assert.deepEqual(clean.listings,{});
  assert.deepEqual(clean.events,[]);
  assert.deepEqual(clean.coverage,[]);
  assert.equal(clean.last_observed_at,null);
  assert.equal(sample(clean,yesterday).state,clean);
  const failed=sample(clean,today,null);
  assert.deepEqual(failed.state.listings,{});
  assert.deepEqual(failed.events,[]);
  const same=sample(failed.state,'2026-12-13T23:01:00.000Z');
  assert.deepEqual(same.events,[]);
  const sold=sample(same.state,'2026-12-13T23:02:00.000Z','unavailable');
  assert.deepEqual(sold.events.map(e=>e.type),['LISTING_REMOVED']);
  assert.equal(sold.events[0].sequence,old.next_event_sequence);
  const returned=sample(sold.state,'2026-12-13T23:03:00.000Z');
  assert.deepEqual(returned.events.map(e=>e.type),['LISTING_RETURNED']);
  assert.equal(retainDay(returned.state,dayOf(today)),returned.state);
});
test('first migration keeps actual samples from today, never redates them',()=>{
  const mixed=sample(old,today).state;
  const clean=retainDay(mixed,dayOf(today));
  assert.equal(clean.started_at,today);
  assert.equal(clean.coverage[0].samples,1);
  assert.equal(Object.values(clean.listings)[0].versions[0].first_at,today);
  assert.equal(clean.last_observed_at,today);
  assert.deepEqual(clean.events,[]);
});
test('restart catches up, retries a failed write, preserves settings and unsent queue',async t=>{
  t.mock.method(Date,'now',()=>Date.parse(today));
  const key='housingHistoryV1:domain';
  const other='housingHistoryV1:campus';
  const saved={[key]:old,[other]:emptyHistory('campus'),housingWatchV1:{enabled:true,events:[{at:yesterday},{at:today}]},housingSyncQueueV1:{records:[1]}};
  let alarm,writes=0;
  globalThis.chrome={storage:{local:{get:async k=>({[k]:saved[k]}),set:async patch=>{
    if(++writes===1)throw Error('interrupted');
    Object.assign(saved,patch);
  }}},alarms:{get:async()=>alarm,create:async(name,opts)=>{assert.equal(name,DAILY);alarm={scheduledTime:opts.when};}}};
  t.after(()=>delete globalThis.chrome);
  const maintain=dailyMaintenance(['domain','campus']);
  await maintain();
  assert.equal(saved[key],old);
  assert.equal(saved[other].retentionDay,dayOf(today));
  assert.deepEqual(saved.housingWatchV1.events,[{at:today}]);
  assert.equal(saved.housingHistoryCleanDay,undefined);
  await maintain();
  assert.equal(alarm.scheduledTime,nextMidnight(Date.now()));
  assert.deepEqual(saved[key].listings,{});
  assert.deepEqual(saved.housingWatchV1,{enabled:true,events:[{at:today}]});
  assert.deepEqual(saved.housingSyncQueueV1,{records:[1]});
  const count=writes;
  await dailyMaintenance(['domain','campus'])();
  assert.equal(writes,count);
});
