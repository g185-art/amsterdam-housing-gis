import {prepareAlpha,checkAlpha} from './private-alpha.mjs';
const alpha=process.argv.includes('--alpha');
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url)),tmp=await fs.mkdtemp('/private/tmp/housing-chain-'),ext=path.join(tmp,'extension'),profile=path.join(tmp,'profile'),file=path.join(tmp,'snapshot.json');
import {build} from '../../deploy/cloud-computer/ourdomain-build.mjs';
if(process.argv.includes('--ourdomain'))await build(ext);
else await fs.cp(path.join(root,'outputs/Amsterdam-Housing-Watch'),ext,{recursive:true});
const bg=path.join(ext,'background.js');await fs.writeFile(bg,(await fs.readFile(bg,'utf8')).replace("chrome.runtime.onMessage.addListener((message, sender, respond) => {","chrome.runtime.onMessage.addListener((message, sender, respond) => { if(message?.type===\"fixture-isolated\")return false;"));
await fs.appendFile(path.join(ext,'background.js'),`\n// Present only in the isolated fixture copy.\nchrome.runtime.onMessage.addListener((m,s,reply)=>{if(m?.type!=='fixture-isolated'||!s.url?.startsWith(chrome.runtime.getURL('fixture-test.html')))return false;serialized(async()=>{const state=await load();state.enabled=true;const site=siteState(state,'domain');site.tabId=123;const names=targetNames('domain',state.settings);await acceptReport(state,'domain',{plans:names.map((name,i)=>({sourceId:String(4000+i),name,status:m.available&&i===0?'available':'unavailable',rent:'',evidence:'ISOLATED SYNTHETIC FIXTURE'}))});if(m.available){
 const diemen=siteState(state,'domain-diemen');diemen.tabId=124;
 await acceptReport(state,'domain-diemen',{plans:[{sourceId:'1113962',name:'Superior Studio',status:'unavailable',rent:'',evidence:'ISOLATED SYNTHETIC FIXTURE'}]});
}
await save(state);await chrome.storage.local.set({housingSnapshotEnabled:true});return {names,diagnostics:site.diagnostics};}).then(reply,e=>reply({error:String(e)}));return true;});\n`);
await fs.writeFile(path.join(ext,'fixture-test.html'),'<html><body>ISOLATED SYNTHETIC TEST ONLY</body></html>');
const options={headless:false,args:[`--disable-extensions-except=${ext}`,`--load-extension=${ext}`,'--no-first-run','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']};let ctx,child;
try{
 ctx=await chromium.launchPersistentContext(profile,options);await ctx.route('https://**/*',r=>r.abort());
 let worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:15000}),id=new URL(worker.url()).host;console.log('isolated extension id',id);
 if(alpha)await prepareAlpha(tmp);
 child=spawn(process.execPath,['scripts/snapshot-service.mjs'],{cwd:root,env:{...process.env,AHI_ALPHA_STATE:alpha?tmp:'',HOUSING_SNAPSHOT_FILE:file,SNAPSHOT_EXTENSION_ID:id},stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>console.log('receiver',String(b).trim()));child.stderr.on('data',b=>console.log('receiver-error',String(b).trim()));await new Promise(r=>setTimeout(r,1500));
 const page=await ctx.newPage();await page.goto(`chrome-extension://${id}/fixture-test.html`);
 const result=await page.evaluate(available=>chrome.runtime.sendMessage({type:'fixture-isolated',available}),alpha);console.log('fixture result',JSON.stringify(result));assert.ifError(result.error);assert.equal(result.diagnostics.status,alpha?'monitor_ok_available':'monitor_ok_no_availability');
 await page.evaluate(()=>chrome.alarms.create('housing-snapshot',{when:Date.now()+1000}));
 let snapshot;for(let i=0;i<30;i++){try{snapshot=JSON.parse(await fs.readFile(file,'utf8'));break;}catch{}await new Promise(r=>setTimeout(r,1000));}
 const initial=await page.evaluate(()=>chrome.storage.local.get('housingSnapshotStatus'));console.log('export status',JSON.stringify(initial));assert.equal(initial.housingSnapshotStatus.error,null);if(!snapshot)throw Error('snapshot not created');assert.equal(snapshot.snapshot.history.length,0);assert.ok(snapshot.snapshot.listings.length>0);
 console.log('snapshot',JSON.stringify({exportedAt:snapshot.exportedAt,monitor:snapshot.snapshot.monitorStatus.find(x=>x.monitor_id==='domain'),listings:snapshot.snapshot.listings.length,history:snapshot.snapshot.history.length}));
 if(alpha){await checkAlpha(tmp,snapshot.snapshot);
 for(let cycle=2;cycle<=3;cycle++){
  const previousExport=await page.evaluate(async()=>(await chrome.storage.local.get('housingSnapshotStatus')).housingSnapshotStatus.last_export_at);
  const report=await page.evaluate(()=>chrome.runtime.sendMessage({type:'fixture-isolated',available:true}));
  assert.ifError(report.error);
  await page.evaluate(()=>chrome.alarms.create('housing-snapshot',{when:Date.now()+500}));
  for(let attempt=0;attempt<50;attempt++){
   const current=await page.evaluate(async()=>(await chrome.storage.local.get('housingSnapshotStatus')).housingSnapshotStatus);
   if(current.last_export_at>previousExport)break;
   if(attempt===49)throw Error('Missing next export: '+JSON.stringify(current));
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  snapshot=JSON.parse(await fs.readFile(file,'utf8'));
 }
 const status=await import('node:child_process').then(({execFileSync})=>JSON.parse(execFileSync(process.execPath,['deploy/cloud-computer/alpha-status.mjs'],{env:{...process.env,AHI_ALPHA_STATE:tmp}})));
 assert.equal(status.sources.length,2);
 for(const source of status.sources){assert.equal(source.validChecks,3);assert.equal(source.observedChecks,3);}
 console.log('PASS three offline cycles for South East and Diemen');

 if(process.argv.includes('--ourdomain')){
  assert.deepEqual(await page.evaluate(async()=>Object.keys((await import('./config.js')).ACTIVE_SITES)),['domain','domain-diemen']);
 }
 const dashboard=await ctx.newPage();await dashboard.goto('chrome-extension://'+id+'/dashboard.html#alerts');
 await dashboard.locator('#focus details').first().waitFor({timeout:5000});
 assert.equal(await dashboard.locator('#focus details').count(),5);
 const toggle=dashboard.locator('#focus summary input').first();await toggle.uncheck();
 await dashboard.locator('#save').click();
 await dashboard.waitForFunction(async()=>Object.values((await chrome.storage.local.get('housingWatchV1')).housingWatchV1.settings.focus||{}).some(s=>!s.enabled),null,{timeout:5000});
 console.log('PASS dashboard saves per-building focus');
 }
 else {
 child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));child=null;
 await page.evaluate(()=>chrome.alarms.create('housing-snapshot',{when:Date.now()+1000}));await new Promise(r=>setTimeout(r,3000));const stopped=await page.evaluate(()=>chrome.storage.local.get('housingSnapshotStatus'));console.log('receiver stopped status',JSON.stringify(stopped));assert.equal(stopped.housingSnapshotStatus.error,'receiver_unavailable_or_rejected');assert.equal(stopped.housingSnapshotStatus.last_export_at,initial.housingSnapshotStatus.last_export_at);
 child=spawn(process.execPath,['scripts/snapshot-service.mjs'],{cwd:root,env:{...process.env,AHI_ALPHA_STATE:'',HOUSING_SNAPSHOT_FILE:file,SNAPSHOT_EXTENSION_ID:id},stdio:['ignore','pipe','pipe']});await new Promise(r=>setTimeout(r,1000));
 await page.evaluate(()=>chrome.alarms.create('housing-snapshot',{when:Date.now()+1000}));await new Promise(r=>setTimeout(r,3000));const restored=await page.evaluate(()=>chrome.storage.local.get('housingSnapshotStatus'));console.log('receiver restored status',JSON.stringify(restored));assert.equal(restored.housingSnapshotStatus.error,null);assert.notEqual(restored.housingSnapshotStatus.last_export_at,stopped.housingSnapshotStatus.last_export_at);
 await ctx.close();ctx=null;ctx=await chromium.launchPersistentContext(profile,options);await ctx.route('https://**/*',r=>r.abort());worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:15000});const p2=await ctx.newPage();await p2.goto(`chrome-extension://${id}/fixture-test.html`);await new Promise(r=>setTimeout(r,1500));console.log('restart alarms',JSON.stringify(await p2.evaluate(()=>chrome.alarms.getAll())));console.log('restart pages',JSON.stringify(ctx.pages().map(p=>p.url()).filter(u=>u.startsWith('https://')).length));const restarted=await p2.evaluate(async()=>{const x=await chrome.storage.local.get(['housingSnapshotEnabled','housingWatchV1','housingHistoryV1:domain']);return {export:x.housingSnapshotEnabled,monitoring:x.housingWatchV1?.enabled,history:!!x['housingHistoryV1:domain'],sites:Object.fromEntries(Object.entries(x.housingWatchV1?.sites||{}).map(([k,v])=>[k,{tabId:v.tabId,paused:v.paused,status:v.status}]))};});console.log('restart stored state',JSON.stringify(restarted));assert.equal(restarted.export,true);assert.equal(restarted.monitoring,true);assert.equal(restarted.history,true);assert.notEqual(restarted.sites.domain.tabId,123);
}
}catch(e){console.error('FAILED',e.stack);process.exitCode=1;}finally{if(child&&child.exitCode===null&&child.signalCode===null){
 const exited=new Promise(resolve=>child.once('exit',resolve));
 child.kill('SIGTERM');
 const timer=setTimeout(()=>child.kill('SIGKILL'),2500);
 await exited;clearTimeout(timer);assert.equal(child.exitCode,0,'receiver did not shut down gracefully');
}
if(ctx)await ctx.close();console.log('isolated evidence directory',tmp);}
