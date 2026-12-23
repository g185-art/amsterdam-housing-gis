import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {isLocalMonitorSender} from '../outputs/Amsterdam-Housing-Watch/monitoring/local-access.js';
import {inspectV0} from '../outputs/Amsterdam-Housing-Watch/validation/model.js';
function harness(overrides={}){
 const {document,Node}=parseHTML(fs.readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/validation.html',import.meta.url),'utf8'));
 const context=vm.createContext({document,Node,Date,console,setTimeout,inspectV0,readV0:async()=>({buildings:[],monitorStatus:[],roomTypes:[],listings:[],history:[]}),readValidationSnapshot:async()=>({targets:[],sites:{}}),runValidationNow:async()=>{},...overrides});
 const code=fs.readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/validation/validation.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^await .*setInterval.*;\s*$/m,'');
 vm.runInContext(code,context);return {context,document,run:code=>vm.runInContext(code,context)};
}
test('trusted validation page accepted; foreign origins and frames denied',()=>{
 const sender={url:'http://127.0.0.1:8765/validation.html',frameId:0,tab:{id:1}};
 assert.equal(isLocalMonitorSender(sender),true);
 for(const url of ['http://evil.test/validation.html','http://127.0.0.1:8766/validation.html','http://127.0.0.1:8765/arbitrary.html'])assert.equal(isLocalMonitorSender({...sender,url}),false);
 assert.equal(isLocalMonitorSender({...sender,frameId:1}),false);
});
test('cached positive listing cannot override stale or failed evidence',()=>{
 const {context,run}=harness();context.snapshot={settings:{interval:60}};context.type={name:'Studio',provider_room_type_id:'1'};
 context.listing={observation_fresh:true,current_available:true,observed_at:new Date(Date.now()-600000).toISOString()};
 for(const site of [{lastChecked:Date.now()-600000},{lastChecked:Date.now(),errorType:'parser'}]){context.site=site;assert.equal(run('availabilityDecision(site,[],type,snapshot,listing).a'),'unknown');}
});
test('each validation refresh rereads V0 and clears displayed data on disconnect',async()=>{
 let reads=0,fail=false;
 const h=harness({readV0:async()=>{reads++;if(fail)throw Error('disconnected');return {buildings:[],monitorStatus:[],roomTypes:[],listings:[],history:[]};}});
 await h.run('refreshLive()');await h.run('refreshLive()');assert.equal(reads,2);
 h.document.getElementById('room-types').innerHTML='<tr><td>old available signal</td></tr>';fail=true;await h.run('refreshLive()');
 assert.equal(h.document.getElementById('room-types').textContent,'');assert.match(h.document.getElementById('connection').textContent,/unavailable|disconnected/i);
});
