import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {OPTIONS,ACTIVE_SITES,DEFAULT_SETTINGS,selectedIds,validateSelection} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {controllerStatus} from '../outputs/Amsterdam-Housing-Watch/monitoring/controller.js';
const canvas=OPTIONS['canvas-diemen'];
const closed='We don’t have any homes available at the moment';
function parse(innerText,action='',overrides={}){
 const link={href:action,innerText:'Book now',getClientRects:()=>[1],getAttribute:()=>null};
 return canvas.parse({title:'Canvas Student Amsterdam Diemen',location:{href:canvas.url},body:{innerText},querySelectorAll:()=>action?[link]:[],...overrides});
}
test('selection retains old active targets and rejects invalid or archived ids',()=>{
 assert.deepEqual(DEFAULT_SETTINGS.targetIds,[...Object.keys(ACTIVE_SITES),'xior-brinktoren','canvas-diemen']);
 assert.equal(DEFAULT_SETTINGS.targetIds.length,7);
 assert.deepEqual(selectedIds({settings:{targetIds:['domain']}}),['domain']);
 assert.deepEqual(selectedIds({settings:{targetIds:[]}}),[]);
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

test('a 403 on an explicit sample stops subsequent mutation and timer lookups',async()=>{
 const {runInNewContext}=await import('node:vm');
 const {readFileSync}=await import('node:fs');
 const timers=new Map();
 let mutate,receive,revision=0,lookups=0;
 const adapter={id:'domain-diemen',matches:()=>true,enrich:async()=>{
  lookups++;
  return revision===0?{plans:[]}:{error:'verification',requests:[{http_status:403}],plans:[]};
 }};
 const env={location:{href:OPTIONS[adapter.id].url},document:{getElementById:()=>null,body:{}},
  HousingProviders:{adapter},HousingParser:{parse:()=>({revision})},HousingSourceEvidence:{inspect:()=>null},
  MutationObserver:class{constructor(fn){mutate=fn;}observe(){}},
  clearTimeout:()=>{},setTimeout:(fn,ms)=>timers.set(ms,fn),
  chrome:{runtime:{onMessage:{addListener:fn=>{receive=fn;}},sendMessage:async()=>({authorized:true})}}};
 runInNewContext(readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/content.js',import.meta.url),'utf8'),env);
 await timers.get(1800)();
 revision++;
 const result=await new Promise(resolve=>receive({type:'sample'},{},resolve));
 assert.equal(result.requests[0].http_status,403);
 revision++;
 mutate();await timers.get(700)();await timers.get(10000)();
 assert.equal(lookups,2);
});

test('late access denial reaches the background even after the sample caller leaves',async()=>{
 const timers=new Map(),reports=[];
 let listener,resolveLate,version=1;
 const adapter={id:'domain',matches:()=>true,enrich:async(_,result)=>version===1?result:new Promise(done=>{resolveLate=done;})};
 const runtime={onMessage:{addListener:fn=>{listener=fn;}},sendMessage:async m=>{
  if(m.type==='monitor-ready')return {authorized:true};
  if(m.type==='report')reports.push(m.result);
 }};
 vm.runInNewContext(fs.readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/content.js',import.meta.url),'utf8'),{
  chrome:{runtime},HousingProviders:{domain:adapter},HousingParser:{parse:()=>({version,plans:[]})},
  HousingSourceEvidence:{inspect:()=>null},document:{getElementById:()=>null},location:{href:OPTIONS.domain.url},
  MutationObserver:class{observe(){}},setTimeout:(fn,ms)=>timers.set(ms,fn)
 });
 await timers.get(1800)();
 version++;
 assert.equal(listener({type:'sample'},null,()=>{}),true);
 resolveLate({requests:[{http_status:403}],plans:[]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reports.at(-1).requests[0].http_status,403);
 assert.equal(listener({type:'sample'},null,()=>{}),false);
});
