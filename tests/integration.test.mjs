import test from 'node:test';
import assert from 'node:assert/strict';
import {SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {HISTORY_PREFIX} from '../outputs/Amsterdam-Housing-Watch/history/repository.js';
test('real background wiring: migration, adapters, archive errors, sender validation and provider isolation',async()=>{
 let now=Date.UTC(2026,8,14,10), nextId=1, failOpen=true, failArchive=false;
 const originalNow=Date.now;Date.now=()=>now;
 try {
  const initial={settings:{interval:120,sound:false,campusMode:'basic'},enabled:false,sites:{},events:[],lastTick:0,noticeError:null};
  const saved={housingWatchV1:initial,housingTenantProfileV1:{values:{email:'private@example.com'}}};
  const tabs=new Map(),handlers={},notices=[],reloads=[];
  const event=name=>({addListener:fn=>handlers[name]=fn});
  const extension='chrome-extension://integration/';
  const domainPlan={sourceId:'1101569',name:'Standard Studio',status:'available',evidence:'Select Apartment',fingerprint:'one',rent:'€ 498'};
  const campusPlan={name:SITES.campus.targets[1],status:'available',evidence:'View Available Units',fingerprint:'one',rent:'€ 621 - € 906 /MO'};
  const result=site=>({error:null,plans:[site==='domain'?domainPlan:campusPlan]});
  globalThis.chrome={
   storage:{local:{get:async key=>structuredClone({[key]:saved[key]}),set:async value=>{
    if(failArchive && Object.keys(value).some(k=>k.startsWith(HISTORY_PREFIX)))throw Error('quota test');Object.assign(saved,structuredClone(value));
   }},session:{get:async()=>({}),set:async()=>{}}},
   runtime:{getURL:p=>extension+p,getContexts:async()=>[{}],sendMessage:async()=>({ok:true}),openOptionsPage:async()=>{},onMessage:event('message'),onInstalled:event('installed'),onStartup:event('startup')},
   offscreen:{createDocument:async()=>{}},
   alarms:{get:async()=>null,create:async()=>{},clear:async()=>{},onAlarm:event('alarm')},
   notifications:{getPermissionLevel:async()=> 'granted',create:async(id,o)=>notices.push({id,o}),onClicked:event('notification')},
   action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},onClicked:event('action')},windows:{update:async()=>{}},
   tabs:{create:async({url})=>{if(failOpen&&url===SITES.domain.url)throw Error('tab failed');const t={id:nextId++,url,status:'complete'};tabs.set(t.id,t);return t;},
    get:async id=>{if(!tabs.has(id))throw Error('missing');return tabs.get(id);},update:async(id,p)=>Object.assign(tabs.get(id),p),reload:async id=>reloads.push(id),
    sendMessage:async id=>result(tabs.get(id).url===SITES.domain.url?'domain':'campus'),onRemoved:event('removed')}
  };
  await import('../outputs/Amsterdam-Housing-Watch/background.js');
  const request=(m,sender={url:extension+'dashboard.html'})=>new Promise(resolve=>handlers.message(m,sender,resolve));
  const state=()=>saved.housingWatchV1;
  const report=(site,r=result(site),sender={url:SITES[site].url,frameId:0,tab:{id:state().sites[site].tabId}})=>request({type:'report',site,result:r},sender);
  assert.equal((await request({type:'get-state'})).settings.interval,120);
  await request({type:'start'});assert.equal(state().sites.domain.paused,true);assert.equal(state().sites['domain-diemen'].paused,false);
  assert.ok(tabs.size===4);assert.equal(saved.housingTenantProfileV1.values.email,'private@example.com');
  now+=120000;await report('domain-diemen');assert.ok(saved[HISTORY_PREFIX+'domain-diemen'].events.filter(e=>e.type==='NEW_LISTING').length===1);
  failOpen=false;await request({type:'resume',site:'domain'});now+=120000;await report('domain');
  assert.equal(Object.values(saved[HISTORY_PREFIX+'domain'].listings)[0].listing.source_id,'1101569');
  const snapshot=JSON.stringify(saved[HISTORY_PREFIX+'domain']);
  const ignored=await report('domain',result('domain'),{url:SITES.domain.url,frameId:0,tab:{id:999}});assert.equal(ignored.ignored,true);
  assert.equal(JSON.stringify(saved[HISTORY_PREFIX+'domain']),snapshot);
  assert.ok((await request({type:'get-history',site:'domain'},{url:SITES.domain.url,frameId:0})).error);
  now+=120000;await report('domain',{error:'verification',plans:[]});
  reloads.length=0;now+=120000;handlers.alarm({name:'housing-watch-poll'});await request({type:'get-state'});
  assert.ok(!reloads.includes(state().sites.domain.tabId));assert.ok(reloads.includes(state().sites['domain-diemen'].tabId));
  now+=120000;await report('domain');assert.equal(saved[HISTORY_PREFIX+'domain'].events.filter(e=>e.type==='NEW_LISTING').length,1);
  failArchive=true;now+=120000;await report('domain',{error:null,plans:[{...domainPlan,status:'unavailable',fingerprint:'none'}]});
  assert.match(state().sites.domain.historyError,/quota/);assert.equal(state().sites.domain.plans['Standard Studio'].status,'unavailable');
  now+=120000;await report('domain');assert.ok(notices.filter(n=>n.id==='housing:domain:available:domain-south-east:room-type:id:1101569').length===2);
  failArchive=false;now+=120000;await report('domain');assert.equal(state().sites.domain.historyError,null);
  const exported=await request({type:'get-history',site:'domain',export:true});
  assert.ok(exported.events.every(e=>e.listing_id.startsWith('domain:')));assert.ok(!JSON.stringify(exported).includes('private@example.com'));
  assert.equal((await request({type:'get-history',site:'xior'})).error,'未知站点');
  const monitorSender={url:SITES.domain.url,frameId:0,tab:{id:state().sites.domain.tabId}};
  assert.equal((await request({type:'monitor-ready',site:'domain'},monitorSender)).authorized,true);
  assert.equal((await request({type:'monitor-ready',site:'domain'},{...monitorSender,tab:{id:999}})).authorized,false);
  assert.equal((await request({type:'monitor-ready',site:'campus'},monitorSender)).authorized,false);
  const noticeCount=notices.length;
  now+=120000;await report('domain',{error:null,plans:[domainPlan,domainPlan]});
  assert.equal(state().sites.domain.errorType,'structure');
  assert.equal(notices.slice(noticeCount).filter(n=>n.id.endsWith(':available')).length,0);
  now+=120000;await report('domain',{error:null,plans:[{...domainPlan,status:'unavailable'}]});
  const bookingUrl=SITES.domain.url+'#synthetic-test';
  now+=120000;await report('domain',{error:null,plans:[{...domainPlan,bookingUrl}]});
  assert.ok(notices.at(-1).o.message.includes(bookingUrl));
  assert.ok(notices.at(-1).o.message.includes(new Date(now).toISOString()));
  await handlers.notification('housing:domain:available:domain-south-east:room-type:id:1101569');
  assert.equal([...tabs.values()].at(-1).url,bookingUrl);
  now+=120000;await report('domain',{error:null,plans:[{...domainPlan,sourceId:'new-type',name:'Another type',status:'unavailable'}]});
  assert.equal(state().sites.domain.plans['Standard Studio'].status,'unknown');

  const count=notices.filter(n=>n.id.startsWith('housing:domain:available:')).length;
  const settings=await request({type:'settings',value:{interval:60,sound:false,campusMode:'single',focus:{domain:{enabled:false,rooms:[]}}}});
  assert.ok(settings.ok);
  now+=120000;await report('domain',{error:null,plans:[{...domainPlan,status:'unavailable'}]});
  now+=120000;await report('domain');
  assert.equal(notices.filter(n=>n.id.startsWith('housing:domain:available:')).length,count);
  assert.equal(state().sites.domain.plans['Standard Studio'].status,'available');

  const previousGood=state().sites.domain.lastGood;
  now+=60000;
  await report('domain',{plans:[{...domainPlan,status:'unknown'}]});
  assert.equal(state().sites.domain.lastGood,previousGood);
  assert.equal(state().sites.domain.errorType,'structure');
  const retry=state().sites.domain.nextAt;
  now+=5000;
  await report('domain',{plans:[{...domainPlan,status:'unknown'}]});
  assert.equal(state().sites.domain.nextAt,retry);
  assert.equal(state().sites.domain.failures,1);
  await report('domain');
  // One unresponsive page must not strand later targets or the command queue.
  const stuck=state().sites.domain,other=state().sites['domain-diemen'];
  now+=120000;
  Object.assign(stuck,{pendingSince:now-50000,lastChecked:0,nextAt:0});
  Object.assign(other,{lastChecked:now,nextAt:0,paused:false,failures:0});
  const realTimer=globalThis.setTimeout,send=chrome.tabs.sendMessage;
  globalThis.setTimeout=(fn,ms,...args)=>realTimer(fn,ms===15000?1:ms,...args);
  chrome.tabs.sendMessage=id=>id===stuck.tabId?new Promise(()=>{}):send(id);
  reloads.length=0;
  const poll=async()=>{handlers.alarm({name:'housing-watch-poll'});await request({type:'get-state'});};
  try{await poll();}finally{globalThis.setTimeout=realTimer;chrome.tabs.sendMessage=send;}
  assert.equal(state().sites.domain.errorType,'network');
  assert.ok(!reloads.includes(stuck.tabId)&&reloads.includes(other.tabId));
  now+=60000;await poll();assert.ok(!reloads.includes(stuck.tabId));
  now+=60000;await poll();assert.ok(reloads.includes(stuck.tabId));
  // A hung navigation respects backoff and does not stop other sites.
  await report('domain');
  const tab=tabs.get(stuck.tabId);
  tab.status='loading';
  Object.assign(state().sites.domain,{pendingSince:now,nextAt:0});
  reloads.length=0;
  now+=60000;await poll();
  assert.equal(state().sites.domain.errorType,'network');
  assert.ok(!reloads.includes(tab.id));
  now+=60000;await poll();assert.ok(!reloads.includes(tab.id));
  now+=60000;await poll();assert.equal(reloads.filter(id=>id===tab.id).length,1);
  tab.status='complete';
  await report('domain');
  assert.equal(state().sites.domain.failures,0);
  // Wake after eight hours with an unfinished sample. Never re-date the old DOM.
  const beforeSleep=state().sites.domain.lastGood;
  state().sites.domain.pendingSince=now+1;
  let samples=0;
  chrome.tabs.sendMessage=id=>{if(id===tab.id)samples++;return send(id);};
  reloads.length=0;
  now+=8*3600000;await poll();
  assert.equal(samples,0);
  assert.equal(state().sites.domain.lastGood,beforeSleep);
  assert.equal(reloads.filter(id=>id===tab.id).length,1);
  now+=1000;await report('domain');
  assert.equal(state().sites.domain.lastGood,now);
  const historyCount=saved[HISTORY_PREFIX+'domain'].events.length;
  const alerts=notices.length;
  for(let i=0;i<10;i++){now+=60000;await report('domain');}
  assert.equal(saved[HISTORY_PREFIX+'domain'].events.length,historyCount);
  assert.equal(notices.length,alerts);
 } finally {Date.now=originalNow;}
});
