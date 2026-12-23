// Private, bounded desktop publisher. Never shipped in the public extension.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {join,dirname} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {build} from './ourdomain-build.mjs';
import {allowed,campaignClock,restriction} from './mac-trial.mjs';
import {createSnapshotServer} from '../../scripts/snapshot-service.mjs';
import {projectPublic,shouldWrite,withdraw} from '../../scripts/public-snapshot.mjs';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';

process.umask(0o077);
const here=fileURLToPath(import.meta.url),root=dirname(dirname(dirname(here)));
const dir=join(homedir(),'.ahi-shared-southeast'),file=n=>join(dir,n);
const label='local.ahi.shared.southeast',config=join(root,'edge/wrangler.e1.toml');
const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
function save(name,data){
 fs.writeFileSync(file(name+'.tmp'),JSON.stringify(data),{mode:0o600});
 fs.renameSync(file(name+'.tmp'),file(name));
}
function onPower(){return execFileSync('/usr/bin/pmset',['-g','batt'],{encoding:'utf8'}).includes('AC Power');}
async function run(wrangler){
 const ext=file('extension'),source=new URL(TARGETS.domain.applicationUrl);
 const start=read('start.json'),clock=campaignClock(start),end=start+72*3600000;
 const status={startedAt:new Date(start).toISOString(),until:new Date(end).toISOString(),writes:0};
 let ctx,server,stage='startup',stop=null;
 const last=fs.existsSync(file('cursor.json'))?read('cursor.json'):{attempt:0,observed:0};
 function publish(snapshot){
  const day=new Date().toISOString().slice(0,10);
  if(last.day!==day){last.day=day;last.count=0;}
  if(last.count>=800)throw Error('Daily write budget reached');
  last.count++;last.attempt=Date.now();save('cursor.json',last);
  save('public.json',snapshot);
  execFileSync(process.execPath,[wrangler,'kv','key','put','v0','--binding','PUBLIC_SNAPSHOT','--config',config,
   '--path',file('public.json'),'--remote'],{cwd:root,stdio:'ignore',timeout:35000,
    env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 }
 function revoke(){
  if(!last.open)return;
  publish(withdraw(last.open));
  last.open=null;save('cursor.json',last);status.available=0;
 }
 const note=phase=>save('status.json',{...status,phase,checkedAt:new Date().toISOString()});
 const stopping=()=>stop||clock()||(fs.existsSync(file('STOP'))?'stopped':null);
 process.on('SIGTERM',()=>{stop='stopped';});process.on('SIGINT',()=>{stop='stopped';});
 try{
  if(stopping()||!onPower())return note('inactive');
  note(stage);
  await build(ext,true,true);
  stage='browser';
  ctx=await chromium.launchPersistentContext(file('profile'),{headless:false,acceptDownloads:false,serviceWorkers:'allow',
   args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
  ctx.on('close',()=>{stop='browser_closed';});
  await ctx.route(/^https?:/,route=>{
   const q=route.request(),url=q.url(),type=q.resourceType(),u=new URL(url);
   if(stopping()||!allowed(url,q.method(),type,Date.now(),end))return route.abort();
   if(u.protocol==='https:'&&['document','fetch','xhr'].includes(type)&&u.origin!==source.origin)return route.abort();
   return route.continue();
  });
  ctx.on('response',r=>{
   const denied=restriction(r.url(),r.status(),r.request().resourceType());
   if(denied){status.http=denied.code;status.requestKind=denied.kind;status.endpoint=new URL(r.url()).pathname.endsWith('/availableunits.aspx')?'units':'floorplans';stop='access_restricted';}
  });
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:15000});
  const id=new URL(worker.url()).host;
  stage='receiver';
  server=createSnapshotServer({file:file('local.json'),extensionId:id});
  server.listen(8766,'127.0.0.1');await once(server,'listening');
  stage='setup';
  const page=await ctx.newPage();
  await page.goto('chrome-extension://'+id+'/snapshot-setup.html');
  await page.check('#enabled');
  await page.goto('chrome-extension://'+id+'/dashboard.html');
  const command=message=>page.evaluate(m=>chrome.runtime.sendMessage(m),message);
  if(!(await command({type:'settings',value:{interval:120,sound:false,campusMode:'single'}}))?.ok)throw Error();
  const saved=await command({type:'monitoring-status'});
  if(!saved.enabled&&!(await command({type:'start',targetIds:['domain']}))?.ok)throw Error();

  note('waiting');
  let failures=0;
  while(!stopping()){
   await sleep(5000);
   if(stopping())break;
   if(!onPower()){stop='power_disconnected';break;}
   stage='monitor';
   const health=await command({type:'monitoring-status'});
   if(!health.enabled||health.rows.length!==1||health.rows[0].id!=='domain'){stop='selection_changed';break;}
   const row=health.rows[0];
   status.lastSuccess=row.lastSuccess;
   status.error=row.errorType||null;
   if(row.paused){stop='paused';break;}
   if(row.status!=='healthy'||!fs.existsSync(file('local.json'))){revoke();note('waiting');continue;}
   if(row.lastSuccess<start||(!last.open&&!shouldWrite(last,Date.now(),row.lastSuccess))){note('monitoring');continue;}
   const envelope=read('local.json');
   const live=await command({type:'housing-data-v0'});
   let snapshot;
   try{snapshot=projectPublic(envelope,live);}catch{if(row.lastSuccess>last.observed)revoke();note('export_not_confirmed');continue;}
   const stamp=Date.parse(snapshot.monitorStatus[0].last_success);
   if(last.open&&stamp>last.observed&&last.open.listings.some(old=>old.current_available&&
     !snapshot.listings.some(l=>l.listing_id===old.listing_id&&l.current_available)))revoke();
   if(stopping()||!shouldWrite(last,Date.now(),stamp))continue;
   stage='publisher';
   try{publish(snapshot);}catch{
    note('write_failed');
    if(++failures>=3)stop='writer_unavailable';
    continue;
   }
   failures=0;last.observed=stamp;last.open=snapshot.listings.some(l=>l.current_available)?snapshot:null;save('cursor.json',last);
   status.writes++;status.exportedAt=envelope.exportedAt;status.publishedAt=new Date().toISOString();
   status.rooms=snapshot.listings.length;status.available=snapshot.listings.filter(l=>l.current_available).length;
   fs.appendFileSync(file('published.jsonl'),JSON.stringify(status)+'\n');
   note('published');
  }
  note(stopping()||'stopped');
 }catch{note(stop||stage+'_failed');process.exitCode=1;}
 finally{try{revoke();}catch{note('withdrawal_failed');}await ctx?.close().catch(()=>{});server?.close();}
}
const command=process.argv[2];
if(command==='status')console.log(fs.existsSync(file('status.json'))?read('status.json'):{phase:'not_started'});
else if(command==='stop'&&fs.existsSync(dir))fs.writeFileSync(file('STOP'),'stop');
else if(command==='start-72h'&&process.platform==='darwin'){
 const bin=fs.realpathSync(process.env.AHI_WRANGLER_BIN||'');
 if(!bin.endsWith('/wrangler/bin/wrangler.js')||!onPower())throw Error('Check Wrangler and AC power');
 fs.mkdirSync(dir,{mode:0o700});
 await build(file('extension'),false,true);
 save('start.json',Date.now());
 const plist=file(label+'.plist');
 save(label+'.plist',{Label:label,ProgramArguments:[process.execPath,here,'run',bin],RunAtLoad:true,KeepAlive:false,
  WorkingDirectory:dir,ProcessType:'Interactive',StandardErrorPath:file('startup.log')});
 execFileSync('/usr/bin/plutil',['-convert','xml1',plist]);
 execFileSync('/bin/launchctl',['bootstrap','gui/'+process.getuid(),plist]);
}else if(command==='run'&&process.cwd()===dir)await run(process.argv[3]);
else throw Error('Expected status, stop or start-72h on macOS');
