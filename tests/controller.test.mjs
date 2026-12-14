import test from 'node:test';import assert from 'node:assert/strict';
import {controllerStatus} from '../outputs/Amsterdam-Housing-Watch/monitoring/controller.js';
import {ACTIVE_SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
test('controller distinguishes stopped, starting, healthy, request and parser failures',()=>{
 const now=Date.now(),state={enabled:true,settings:{interval:60},sites:Object.fromEntries(Object.keys(ACTIVE_SITES).map(id=>[id,{tabId:1,lastGood:now,lastChecked:now,plans:{p:{status:'unavailable',checkedAt:now}},nextAt:now+60000}]))};
 assert.equal(controllerStatus({...state,enabled:false},now).status,'stopped');
 assert.equal(controllerStatus(state,now).status,'running');
 state.sites.domain.failures=1;state.sites.domain.errorType='network';assert.equal(controllerStatus(state,now).errors[0].kind,'network');
 state.sites.domain.errorType='structure';assert.equal(controllerStatus(state,now).errors[0].kind,'parser');
 assert.equal(controllerStatus(state,now).status,'error');
 assert.equal(controllerStatus({enabled:true,sites:{},settings:{interval:60}},now).status,'starting');
});
import fs from 'node:fs';import {parseHTML} from 'linkedom';
test('popup calls existing start/stop commands and reopens from background state',async()=>{
 const html=fs.readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/popup.html',import.meta.url),'utf8');
 const originals={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,addEventListener:globalThis.addEventListener};
 let enabled=false,close,storageListener,share;const sent=[];const timers=new Set();
 globalThis.chrome={tabs:{query:async()=>[{url:'http://127.0.0.1:4187/'}]},runtime:{sendMessage:async({type,targetIds,connectWebsite})=>{if(type==='start'){assert.deepEqual(targetIds,['domain']);assert.equal(connectWebsite,true);share=connectWebsite;}sent.push(type);if(type==='start')enabled=true;if(type==='stop')enabled=false;return type==='monitoring-status'?{enabled,status:enabled?'running':'stopped',errors:[],lastCheck:enabled?Date.now():null,nextCheck:null}:{ok:true};}},storage:{local:{get:async()=>({showOnAHI:share}),set:async data=>{share=data.showOnAHI;}},onChanged:{addListener:fn=>storageListener=fn}}};
 globalThis.setInterval=fn=>{timers.add(fn);return fn;};globalThis.clearInterval=fn=>timers.delete(fn);globalThis.addEventListener=(name,fn)=>{if(name==='pagehide')close=fn;};
 const reopen=async n=>{globalThis.document=parseHTML(html).document;await import('../outputs/Amsterdam-Housing-Watch/popup.js?test='+n);await new Promise(resolve=>setImmediate(resolve));};
 try{await reopen(1);
 const shareBox=document.getElementById('site-share');
 assert.equal(shareBox.checked,true);
 assert.equal(share,undefined);assert.match(document.getElementById('start').textContent,/connect to AHI/);assert.equal(document.getElementById('site-return').href,'http://127.0.0.1:4187/');
 assert.match(document.getElementById('status').textContent,/Stopped/);
 await document.getElementById('start').onclick();assert.equal(sent.includes('start'),false);
 document.querySelector('input[value="domain"]').checked=true;
 await document.getElementById('start').onclick();assert.match(document.getElementById('status').textContent,/Running/);close();assert.equal(timers.size,0);assert.equal(enabled,true);
 await reopen(2);assert.equal(share,true);
 const toggle=document.getElementById('site-share');
 assert.equal(toggle.checked,true);
 storageListener({showOnAHI:{newValue:false}},'local');
 assert.equal(toggle.checked,false);
 await toggle.onchange();assert.equal(share,false);
 assert.match(document.getElementById('status').textContent,/Running/);await document.getElementById('stop').onclick();close();
 await reopen(3);assert.equal(document.getElementById('site-share').checked,false);assert.equal(document.getElementById('start').textContent,'Start monitoring');assert.match(document.getElementById('status').textContent,/Stopped/);assert.equal(sent.filter(s=>s==='start').length,1);assert.equal(sent.filter(s=>s==='stop').length,1);close();
 }finally{Object.assign(globalThis,originals);}
});
