import test from 'node:test';
import assert from 'node:assert/strict';
import {OPTIONS,ACTIVE_SITES,selectedIds,validateSelection} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {controllerStatus} from '../outputs/Amsterdam-Housing-Watch/monitoring/controller.js';
const canvas=OPTIONS['canvas-diemen'];
const closed='We don’t have any homes available at the moment';
function parse(innerText,action='',overrides={}){
 const link={href:action,innerText:'Book now',getClientRects:()=>[1],getAttribute:()=>null};
 return canvas.parse({title:'Canvas Student Amsterdam Diemen',location:{href:canvas.url},body:{innerText},querySelectorAll:()=>action?[link]:[],...overrides});
}
test('selection retains old active targets and rejects invalid or archived ids',()=>{
 assert.deepEqual(selectedIds({settings:{}}),Object.keys(ACTIVE_SITES));
 assert.ok(!selectedIds({}).includes(canvas.id));
 assert.ok(OPTIONS['xior-brinktoren']&&!ACTIVE_SITES['xior-brinktoren']);
 for(const value of [[],null,['domain','domain'],['campus'],['__proto__'],['domain','foo']])assert.throws(()=>validateSelection(value));
 assert.deepEqual(selectedIds({settings:{targetIds:validateSelection([canvas.id])}}),[canvas.id]);
});
test('Canvas requires the Diemen identity and independent visible booking evidence, never units',()=>{
 const action='https://canvas-student-amsterdam-diemen-example.securerc.co.uk/onlineleasing/test/oleapplication.aspx';
 assert.deepEqual(parse(closed),{pageSignal:'noHomes',plans:[]});
 assert.deepEqual(parse('Diemen\nStudios available now!',action),{pageSignal:'reviewOpening',plans:[]});
 for(const row of [parse('Register interest'),parse('Studios available now'),parse('No studios available now',action),
  parse('Studios available now',action+'?id=%7Bid%7D'),parse('Homes available now','https://example.org/oleapplication.aspx'),
  parse(closed,action),parse(closed+'\nHomes available now'),parse(closed,'',{location:{href:canvas.url+'?property=other'}}),
  parse(closed,'',{title:'Rotterdam'}),parse('Verify you are human '+closed)]){
   assert.ok(row.error);assert.deepEqual(row.plans,[]);
 }
});
test('expired or stopped page signals and partial hints are not current',()=>{
 const now=Date.now(),record={lastChecked:now,lastGood:now,tabId:1};
 const state={enabled:true,settings:{targetIds:[canvas.id,'student-experience']},sites:{[canvas.id]:{...record,pageSignal:'noHomes'},'student-experience':{...record,errorType:'partial',reviewHints:[{name:'Test'}]}}};
 const check=(at,enabled=true)=>controllerStatus({...state,enabled},at).rows;
 assert.equal(check(now).find(r=>r.id===canvas.id).pageSignal,'noHomes');
 assert.equal(check(now).find(r=>r.id==='student-experience').hints.length,1);
 for(const rows of [check(now+180001),check(now,false)])assert.ok(rows.every(r=>!r.pageSignal&&!r.hints.length));
});
