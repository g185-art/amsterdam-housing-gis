// Single-owner, single graphical session. No live activity on import or status.
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {build} from './ourdomain-build.mjs';
import {sample,report} from './coverage.mjs';
import {createSnapshotServer} from '../../scripts/snapshot-service.mjs';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';

const here=fileURLToPath(import.meta.url);
const dir=join(homedir(),'.ahi-ourdomain-03'),path=name=>join(dir,name);
const targets=['domain','domain-diemen'],duration=72*3600000;
const urls=targets.map(id=>new URL(TARGETS[id].applicationUrl));
const read=name=>JSON.parse(readFileSync(path(name),'utf8'));
function save(name,value){
 writeFileSync(path(name+'.tmp'),JSON.stringify(value),{mode:0o600});
 renameSync(path(name+'.tmp'),path(name));
}
export function allowed(url,method,kind,now,end){
 if(now>=end)return false;
 const u=new URL(url);
 if(u.origin==='http://127.0.0.1:8766')return method==='POST'&&u.pathname==='/ingest';
 if(u.protocol!=='https:'||!['GET','HEAD'].includes(method))return false;
 if(kind==='document')return urls.some(t=>t.href===u.href);
 if(['xhr','fetch'].includes(kind))return urls.some(t=>{
  const units=new URL('availableunits.aspx',t);
  return units.origin===u.origin&&units.pathname===u.pathname;
 });
 return ['script','stylesheet','font','image','media'].includes(kind);
}
export function running(start,now){
 return Number.isSafeInteger(start)&&start>0&&now>=start&&now-start<duration;
}
// Wall time includes suspend. The monotonic limit also survives backwards adjustments.
export function campaignClock(start,origin=performance.now()){
 let previous=start,reason=null;
 return (now=Date.now(),tick=performance.now())=>{
  if(!reason){
   if(now<previous||tick<origin)reason='clock_error';
   else if(!running(start,now)||tick-origin>=duration)reason='finished';
   previous=now;
  }
  return reason;
 };
}
export async function finalize(record,cleanup){
 let ok=true;
 try{record();}catch{ok=false;}
 finally{await cleanup();}
 return ok;
}
// Log no URL, headers, query parameters or response bodies.
export function restriction(url,code,kind){
 if(![401,403,429].includes(code)||!['document','fetch','xhr'].includes(kind))return null;
 const index=urls.findIndex(u=>u.origin===new URL(url).origin);
 return index<0?null:{target:targets[index],code,kind};
}
export function atStop(state,envelope,now){
 try{
  const next=sample(structuredClone(state),envelope,now);
  delete next.error;
  return {state:next,summary:report(next,now)};
 }catch{
  const next={...state,error:'missing_invalid_or_older_snapshot'};
  return {state:next,summary:report(next,now)};
 }
}
function status(){
 const info=read('run.json'),now=Date.now();
 let state=existsSync(path('coverage.json'))?read('coverage.json'):null;
 let final=existsSync(path('final.json'))?read('final.json'):null;
 // Early 0.3 runs sampled only on the minute. Reconstruct from a pre-stop export, read-only.
 if(!final&&state&&info.phase==='access_restricted'&&existsSync(path('v0.json'))){
  const recovered=atStop(state,read('v0.json'),info.at);
  final={...recovered.summary,reason:info.phase,meetsCoverage:false,reconstructed:true};
  state=recovered.state;
 }
 const coverage=state?report(state,now):null;
 return {...info,final,heartbeatFresh:info.phase==='monitoring'&&running(info.start,now)&&now>=info.at&&now-info.at<90000,coverage};
}
async function run(){
 // Exclusive creation forbids silently restarting the clock or reusing another profile.
 const start=Date.now(),clock=campaignClock(start),end=start+duration,file=path('v0.json'),ext=path('extension');
 writeFileSync(path('started'),String(start),{flag:'wx',mode:0o600});
 let ctx,setup,server,site,power,timer,stopping=false,phase='starting',stage='preflight';
 let state={start,sampled:start},restrictionInfo;
 function note(value){
  phase=value;
  save('run.json',{phase,stage,start,restriction:restrictionInfo,deadline:new Date(end).toISOString(),at:Date.now()});
 }
 function measure(){
  const now=Date.now();
  let envelope;
  try{envelope=read('v0.json');}catch{}
  const result=atStop(state,envelope,now);
  state=result.state;
  save('coverage.json',state);
  return result.summary;
 }
 async function stop(reason){
  if(stopping)return;
  stopping=true;
  clearInterval(timer);
  function release(){
   for(const child of [site,power])if(child&&!child.killed)child.kill();
   if(server?.listening)server.close();
  }
  const failSafe=setTimeout(()=>{release();process.exit(1);},15000);
  const recorded=await finalize(()=>{
   note(reason);
   const summary=measure();
   save('final.json',{...summary,reason,meetsCoverage:reason==='finished'&&summary.meetsCoverage});
  },async()=>{
   release();
   if(setup)await Promise.race([setup.evaluate(()=>chrome.runtime.sendMessage({type:'stop'})).catch(()=>{}),wait(2000)]);
   await ctx?.close().catch(()=>{});
  });
  clearTimeout(failSafe);
  process.exit(recorded&&(reason==='finished'||reason==='stopped')?0:1);
 }
 note(phase);
 process.on('SIGTERM',()=>stop('stopped'));
 process.on('SIGINT',()=>stop('stopped'));
 process.on('uncaughtException',()=>stop('runtime_error'));
 process.on('unhandledRejection',()=>stop('runtime_error'));
 timer=setInterval(()=>{
  if(stopping)return;
  if(existsSync(path('STOP')))return stop('stopped');
  const reason=clock();
  if(reason)return stop(reason);
  if(phase==='starting'&&Date.now()-start>90000)return stop('startup_timeout');
 },1000);
 try{
  if(!execFileSync('/usr/bin/pmset',['-g','batt'],{encoding:'utf8'}).includes('AC Power'))throw Error();
  stage='build';await build(ext);await build(ext,true);
  stage='website';
  site=spawn(process.execPath,[fileURLToPath(new URL('../../scripts/serve-gis.mjs',import.meta.url))],{
   env:{HOUSING_SNAPSHOT_FILE:file},stdio:['ignore','pipe','ignore']});
  site.once('exit',()=>stop('website_exit'));
  await once(site.stdout,'data');
  stage='chromium';
  ctx=await chromium.launchPersistentContext(path('profile'),{headless:false,acceptDownloads:false,
   args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
  ctx.on('close',()=>stop('browser_exit'));
  await ctx.route(/^https?:/,route=>{
   const req=route.request();
   const reason=clock();
   if(reason&&!stopping)void stop(reason);
   if(!stopping&&allowed(req.url(),req.method(),req.resourceType(),Date.now(),end))return route.continue();
   return route.abort();
  });
  ctx.on('response',r=>{
   const denied=restriction(r.url(),r.status(),r.request().resourceType());
   if(!stopping&&denied){restrictionInfo=denied;void stop('access_restricted');}
  });
  stage='receiver';
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:20000});
  const extensionId=new URL(worker.url()).host;
  server=createSnapshotServer({extensionId,file});
  server.listen(8766,'127.0.0.1');await once(server,'listening');
  stage='setup';
  setup=await ctx.newPage();
  await setup.goto('chrome-extension://'+extensionId+'/snapshot-setup.html');
  await setup.check('#enabled');
  const ids=await setup.evaluate(async()=>Object.keys((await import('./config.js')).ACTIVE_SITES));
  if(JSON.stringify(ids)!==JSON.stringify(targets))throw Error();
  power=spawn('/usr/bin/caffeinate',['-i','-w',String(process.pid),'-t',String(duration/1000)],{stdio:'ignore'});
  power.once('exit',()=>stop('sleep_assertion_ended'));
  stage='monitor';
  if(stopping||existsSync(path('STOP'))||clock())return stop('stopped');
  const result=await setup.evaluate(()=>chrome.runtime.sendMessage({type:'start'}));
  if(!result?.ok)throw Error();
  if(stopping)return;
  note('monitoring');
  let last=0;
  while(!stopping){
   await wait(10000);
   if(stopping)break;
   const health=await setup.evaluate(async()=>{
    const {housingWatchV1:s,housingSnapshotStatus:e}=await chrome.storage.local.get(['housingWatchV1','housingSnapshotStatus']);
    return {enabled:s.enabled,paused:Object.values(s.sites).some(r=>r.paused),exportError:e?.error||null};
   });
   if(stopping)break;
   if(!health.enabled||health.paused)return stop(health.paused?'source_paused':'stopped');
   const now=Date.now();
   if(now-last>=60000){
    if(!execFileSync('/usr/bin/pmset',['-g','batt'],{encoding:'utf8'}).includes('AC Power'))return stop('power_disconnected');
    const summary=measure();
    appendFileSync(path('samples.jsonl'),JSON.stringify({at:now,exportError:health.exportError,...summary})+'\n',{mode:0o600});
    last=now;
   }
   if(!stopping)note('monitoring');
  }
 }catch{await stop('error');}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 process.umask(0o077);
 const command=process.argv[2];
 if(command==='status')console.log(JSON.stringify(status(),null,2));
 else if(command==='stop')writeFileSync(path('STOP'),'stop');
 else if(process.platform==='darwin'&&command==='start-72h'){
  mkdirSync(dir,{mode:0o700});
  const label='local.ahi.ourdomain03';
  const plist=path(label+'.plist');
  const job={Label:label,ProgramArguments:[process.execPath,here,'run'],RunAtLoad:true,KeepAlive:false,
   StandardErrorPath:path('startup.log'),WorkingDirectory:dir,ProcessType:'Interactive'};
  writeFileSync(path('startup.log'),'');
  writeFileSync(plist,JSON.stringify(job));
  execFileSync('/usr/bin/plutil',['-convert','xml1',plist]);
  execFileSync('/bin/launchctl',['bootstrap','gui/'+process.getuid(),plist]);
 }else if(process.platform==='darwin'&&command==='run'&&process.cwd()===dir)await run();
 else throw Error('Expected status, stop or explicit start-72h on macOS');
}
