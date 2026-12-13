// Pure replay. No browser, launchd job, sockets, extension startup or file writes.
// Reads one explicitly named local evidence directory and prints aggregate fields only.
import {readFileSync} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import assert from 'node:assert/strict';
import {atStop} from '../../deploy/cloud-computer/mac-trial.mjs';
import {buildingAvailability,validateSnapshot} from '../../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const dir=process.argv[2];
assert.ok(dir&&isAbsolute(dir),'Supply an absolute private stopped campaign directory');
const read=name=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const run=read('run.json');
assert.ok(['finished','stopped','source_paused','access_restricted'].includes(run.phase));
const e=read('v0.json'),snapshot=validateSnapshot(e.snapshot);
const result=atStop({start:run.start,sampled:run.start},e,run.at);
assert.equal(result.summary.error,undefined,'Use a snapshot exported before the stop');
for(const row of result.summary.sources){
 const m=snapshot.monitorStatus.find(m=>m.monitor_id===row.id);
 assert.ok(m);
 const before=buildingAvailability(snapshot,m.building_id,run.at).kind;
 const after=buildingAvailability(snapshot,m.building_id,run.at+m.freshness_threshold_ms+1).kind;
 assert.equal(after,'unverified');
 if(!row.lastValid)assert.notEqual(before,'available');
 console.log({target:row.id,lastValid:row.lastValid,atStop:before,afterExpiry:after});
}
