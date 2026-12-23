// macOS private local run. The extension owns polling, parsing and notifications.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {chromium} from 'playwright';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {packageExtension} from '../../scripts/package-extension.mjs';

process.umask(0o077);
const dir=join(homedir(),'.ahi-minervahaven'),file=name=>join(dir,name);
const here=fileURLToPath(import.meta.url),ext=file('extension');
const target='student-experience',url=TARGETS[target].applicationUrl;
const label='local.ahi.minervahaven',gui='gui/'+process.getuid();
const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
function write(name,data){
 fs.writeFileSync(file(name+'.tmp'),JSON.stringify(data));
 fs.renameSync(file(name+'.tmp'),file(name));
}
const host=new URL(url).origin+'/*',match=new URL(url).origin+new URL(url).pathname+'*';
const restricted='export const ACTIVE_SITES = Object.freeze({"student-experience":activeAdapters["student-experience"]});';
function verifyScope(){
 const m=read('extension/manifest.json');
 const config=fs.readFileSync(join(ext,'config.js'),'utf8');
 if(m.host_permissions?.length!==1||m.host_permissions[0]!==host||
    m.content_scripts?.length!==1||m.content_scripts[0].matches?.length!==1||
    m.content_scripts[0].matches[0]!==match||!config.split('\n').includes(restricted))
  throw Error('Incomplete single-source installation. Do not start.');
}
async function install(){
 fs.mkdirSync(dir,{mode:0o700});
 await packageExtension(resolve(here,'../../../outputs/Amsterdam-Housing-Watch'),file('release.zip'));
 execFileSync('/usr/bin/unzip',['-q',file('release.zip'),'-d',ext]);
 const m=read('extension/manifest.json');
 const script=m.content_scripts.find(s=>s.matches.includes(match));
 if(!script||!m.host_permissions.includes(host))throw Error('Unexpected extension scope');
 m.host_permissions=[host];m.content_scripts=[{...script,matches:[match]}];
 const config=join(ext,'config.js'),source=fs.readFileSync(config,'utf8');
 const line='export const ACTIVE_SITES = activeAdapters;';
 if(!source.includes(line))throw Error('Review scheduler');
 fs.writeFileSync(config,source.replace(line,restricted));
 write('extension/manifest.json',m);
}
function start(){
 let jobState='';
 try{jobState=execFileSync('/bin/launchctl',['print',gui+'/'+label],{encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch{}
 if(jobState&&!/state = not running/.test(jobState))throw Error('Monitor already loaded. Check status first.');
 if(fs.existsSync(file('STOP')))fs.renameSync(file('STOP'),file('stop-'+Date.now()));
 if(jobState){
  execFileSync('/bin/launchctl',['kickstart',gui+'/'+label]);
  return;
 }
 const job=file('job.plist');
 write('job.plist',{Label:label,ProgramArguments:[process.execPath,here,'run'],WorkingDirectory:dir,
  RunAtLoad:true,KeepAlive:false,ProcessType:'Interactive',StandardErrorPath:file('startup.log')});
 execFileSync('/usr/bin/plutil',['-convert','xml1',job]);
 execFileSync('/bin/launchctl',['bootstrap',gui,job]);
}
async function run(){
 if(fs.existsSync(file('STOP')))return;
 const status=fields=>write('status.json',{at:Date.now(),...fields});
 status({phase:'starting'});
 let ctx,closing=false;
 try{
  verifyScope();
  ctx=await chromium.launchPersistentContext(file('profile'),{headless:false,acceptDownloads:false,
   args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
  ctx.on('close',()=>{closing=true;});
  await ctx.route(/^https?:/,route=>{
   const req=route.request(),u=new URL(req.url());
   if(!['GET','HEAD'].includes(req.method())||u.protocol!=='https:'||
    (req.resourceType()==='document'&&req.url()!==url)||
    (['fetch','xhr'].includes(req.resourceType())&&u.origin!==new URL(url).origin))return route.abort();
   return route.continue();
  });
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:20000});
  const popup=new URL('popup.html',worker.url()).href;
  let page=await ctx.newPage();await page.goto(popup);
  const send=async msg=>{
   const result=await page.evaluate(m=>chrome.runtime.sendMessage(m),msg);
   if(result?.error)throw Error('Extension command failed');
   return result;
  };
  const state=await send({type:'monitoring-status'});
  if(!state.enabled){
   await send({type:'settings',value:{interval:120,sound:false,campusMode:'single'}});
   await send({type:'start',targetIds:[target]});
  }
  let previous=null;
  let lastRestore=fs.existsSync(file('restore.json'))?read('restore.json').at:0;
  while(!closing){
   await wait(5000);
   if(closing)break;
   if(page.isClosed()){page=await ctx.newPage();await page.goto(popup);}
   if(fs.existsSync(file('STOP'))){await send({type:'stop'});break;}
   const s=await send({type:'monitoring-status'});
   if(!s.enabled)break;
   const r=s.rows[0];
   if(s.rows.length!==1||r.id!==target)throw Error('Unexpected targets');
   const tab=ctx.pages().find(p=>p.url()===url);
   // Only a missing, closed tab in this single-purpose profile may be
   // restored. Never resume verification, access denial or navigation.
   if(r.paused&&r.errorType==='closed'&&!r.restriction&&!tab&&
      Date.now()-r.lastCheck>15000&&Date.now()-lastRestore>1800000){
    const state=await send({type:'monitoring-status'});
    const current=state.rows[0];
    if(state.enabled&&current?.id===target&&current.paused&&current.errorType==='closed'&&
       !current.restriction&&!fs.existsSync(file('STOP'))){
     lastRestore=Date.now();write('restore.json',{at:lastRestore});
     await send({type:'resume',site:target});
     continue;
    }
   }
   const load=await tab?.evaluate(()=>Math.floor(performance.timeOrigin)).catch(()=>null);
   const info=await page.evaluate(async id=>{
    const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
    const site=s.sites[id],changes=site?.cardChanges||[];
    const active=Object.keys(await chrome.notifications.getAll()).filter(k=>['review','available'].some(kind=>k.startsWith('housing:'+id+':'+kind+':')));
    return {lastChange:changes[0]?.at||null,changes:changes.slice(0,8),reviewed:site?.reviewedCards?.length||0,
     // Attempt timestamp only. Delivery needs active/permission/error evidence.
     lastNotice:s.events.find(e=>e.site===id&&['available','review'].includes(e.kind))?.at||null,
     active:active.length,permission:await chrome.notifications.getPermissionLevel()};
   },target);
   const fresh=!!load&&r.lastCheck>load+1500&&r.lastCheck<=Date.now()&&Date.now()-r.lastCheck<300000;
   const row={phase:r.paused?'paused':!fresh?'waiting':r.status,load:load||null,check:r.lastCheck,
    complete:r.lastSuccess,error:r.errorType||null,http:r.restriction?.code||null,
    hints:fresh&&!r.paused?r.hints.map(h=>({term:h.term,remaining:h.remaining,observedAt:h.observedAt})):[],
    noticeError:s.noticeError,...info};
   status(row);
   const key=JSON.stringify([row.load,row.error,row.lastChange,row.lastNotice,row.noticeError]);
   if((fresh||r.paused)&&key!==previous){
    const log=file('observations.jsonl');
    if(fs.existsSync(log)&&fs.statSync(log).size>=16*1024*1024)
      fs.renameSync(log,log+'.previous');
    fs.appendFileSync(file('observations.jsonl'),JSON.stringify({at:Date.now(),...row})+'\n');
    previous=key;
   }
  }
  status({phase:'stopped'});
 }catch{status({phase:closing?'browser_closed':'failed'});process.exitCode=1;}
 finally{await ctx?.close().catch(()=>{});}
}
const command=process.argv[2];
if(command==='verify'){verifyScope();console.log('Single-source scope OK');}
else if(command==='status'){
 const row=read('status.json');
 const expired=Date.now()-row.at>60000||row.at>Date.now();
 console.log({...row,heartbeatExpired:expired,
  lastNoticeAttempt:row.lastNotice??null,
  inventoryConfirmed:!expired&&row.phase==='healthy'&&row.complete>0&&Date.now()-row.complete<300000});
}else if(command==='stop'&&fs.existsSync(dir))fs.writeFileSync(file('STOP'),'stop');
else if(command==='start'&&process.platform==='darwin'){
 if(!fs.existsSync(dir))await install();
 verifyScope();
 start();
}else if(command==='run'&&process.cwd()===dir)await run();
else throw Error('Expected start, verify, status or stop');
