import assert from 'node:assert/strict';
import {transition} from '../../outputs/Amsterdam-Housing-Watch/state.js';
import {SITES,ACTIVE_SITES} from '../../outputs/Amsterdam-Housing-Watch/config.js';
const unavailable={name:'Standard Studio',status:'unavailable',evidence:'Get Notified',fingerprint:'none',rent:'€ 498'};
const available={...unavailable,status:'available',evidence:'Select Apartment',fingerprint:'one'};
assert.equal(transition({},available).event,'available');
assert.equal(transition(available,available).event,null);
assert.equal(transition(available,unavailable).event,null);
assert.equal(transition(unavailable,available).event,'available');
assert.equal(transition(available,{...available,fingerprint:'two'}).event,null);
console.log('PASS availability transitions: initial, duplicate, sold, relisted, inventory change');
let saved={}, nextId=10, now=1800000000000, permission='granted';
Date.now=()=>now;
const tabs=new Map(), alarms=new Map(), notifications=[], reloads=[];
const handlers={};
const event=name=>({addListener:fn=>{handlers[name]=fn;}});
const extension='chrome-extension://test/';
globalThis.chrome={
  storage:{local:{get:async key=>structuredClone(saved),set:async x=>{Object.assign(saved,structuredClone(x));}}},
  runtime:{getURL:path=>extension+path,getContexts:async()=>[{}],sendMessage:async()=>({ok:true}),openOptionsPage:async()=>{},onMessage:event('message'),onInstalled:event('installed'),onStartup:event('startup')},
  webRequest:{onCompleted:event('response')},
  offscreen:{createDocument:async()=>{}},
  alarms:{get:async name=>alarms.get(name),create:async(name,x)=>{alarms.set(name,x);},clear:async name=>alarms.delete(name),onAlarm:event('alarm')},
  notifications:{getPermissionLevel:async()=>permission,create:async(id,options)=>{notifications.push({id,options});},onClicked:event('notification')},
  action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{},onClicked:event('action')},
  windows:{update:async()=>{}},
  tabs:{
    create:async({url})=>{const tab={id:nextId++,url,status:'complete',windowId:1};tabs.set(tab.id,tab);return tab;},
    update:async(id,props)=>{if(!tabs.has(id))throw Error('missing');Object.assign(tabs.get(id),props);return tabs.get(id);},
    remove:async id=>{tabs.delete(id);},
    get:async id=>{if(!tabs.has(id))throw Error('missing');return tabs.get(id);},
    reload:async id=>{reloads.push({id,at:now});},
    sendMessage:async id=>{const t=tabs.get(id);const key=t.url.includes('southeast-')?'domain':'domain-diemen';return {error:null,plans:key==='domain'?[unavailable]:[{...unavailable,name:'Superior Studio',sourceId:'1113962'}]};},
    onRemoved:event('removed')
  }
};
await import('../../outputs/Amsterdam-Housing-Watch/background.js');
const request=(message,sender={url:extension+'dashboard.html'})=>new Promise(resolve=>handlers.message(message,sender,resolve));
const state=()=>saved.housingWatchV1;
const flush=()=>request({type:'get-state'});
const report=async(key,result)=>request({type:'report',site:key,result},{url:SITES[key].url,frameId:0,tab:{id:state().sites[key].tabId}});
const fresh=await flush();
assert.equal(fresh.enabled,false);
assert.deepEqual(fresh.settings.targetIds,[...Object.keys(ACTIVE_SITES),'xior-brinktoren','canvas-diemen']);
saved.housingWatchV1={...fresh,settings:{...fresh.settings,targetIds:[]}};
assert.ok((await request({type:'start'})).error);
assert.ok((await request({type:'validate-now'})).error);
assert.equal(tabs.size,0);
await request({type:'start',targetIds:Object.keys(ACTIVE_SITES)});
assert.equal(tabs.size,5);assert.equal(state().enabled,true);assert.equal(alarms.get('housing-watch-poll').periodInMinutes,1);
const initialTabCount=tabs.size;await request({type:'start'});assert.equal(tabs.size,initialTabCount);assert.deepEqual([...alarms.keys()].sort(),["housing-history-midnight","housing-watch-poll"]);
console.log('PASS start creates exactly five dedicated monitor tabs and one-minute alarm');
await report('domain',{error:null,plans:[unavailable]});
await report('domain-diemen',{error:null,plans:[{...unavailable,name:'Superior Studio',sourceId:'1113962'}]});
now+=60000;handlers.alarm({name:'housing-watch-poll'});await flush();
assert.equal(reloads.filter(r=>r.id===state().sites.domain.tabId && r.at===now).length,1);
console.log('PASS successful content reports do not postpone the next reload');
await report('domain',{error:null,plans:[available]});await report('domain',{error:null,plans:[available]});
assert.equal(notifications.filter(n=>n.id==='housing:domain:available:domain-south-east:room-type:name:standard%20studio').length,1);
console.log('PASS vacancy notification is deduplicated');
await report('domain',{error:'verification',message:'manual verification',plans:[]});
assert.equal(state().sites.domain.paused,true);assert.equal(state().sites.domain.plans['Standard Studio'].status,'available');
const before=reloads.length;now+=60000;handlers.alarm({name:'housing-watch-poll'});await flush();
assert.equal(reloads.slice(before).filter(r=>r.id===state().sites.domain.tabId).length,0);
console.log('PASS verification pauses refreshing and preserves last valid result');
await report('domain',{error:null,plans:[available]});assert.equal(state().sites.domain.paused,false);
assert.equal(notifications.filter(n=>n.id==='housing:domain:available:domain-south-east:room-type:name:standard%20studio').length,1);
console.log('PASS human-resolved verification resumes without duplicate vacancy');
const beforePartial=structuredClone(saved['housingHistoryV1:domain']);
await report('domain',{error:null,partial:true,plans:[unavailable],complete_unit_types:['test']});
assert.equal(state().sites.domain.errorType,'structure');
assert.equal(saved['housingHistoryV1:domain'].events.length,beforePartial.events.length);
assert.equal(state().sites.domain.plans['Standard Studio'].status,'available');
console.log('PASS partial reports do not manufacture availability changes');
await report('domain',{error:null,plans:[]});assert.equal(state().sites.domain.errorType,'missing-target');
assert.equal(state().sites.domain.plans['Standard Studio'].status,'available');
console.log('PASS missing target is an error, not an empty-stock update');
const checkpoint=state().sites.domain.lastChecked;
await request({type:'report',site:'domain',result:{error:null,plans:[unavailable]}},{url:SITES.domain.url,frameId:0,tab:{id:999}});
assert.equal(state().sites.domain.lastChecked,checkpoint);
console.log('PASS reports from non-monitor tabs are ignored');
permission='denied';await request({type:'test'});assert.match(state().noticeError,/通知发送失败/);
console.log('PASS denied notification permission is surfaced');
await request({type:'stop'});assert.deepEqual([...alarms.keys()],["housing-history-midnight"]);assert.equal(state().enabled,false);
const stopped=reloads.length;now+=60000;handlers.alarm({name:'housing-watch-poll'});await flush();assert.equal(reloads.length,stopped);
console.log('PASS stopping removes the alarm and prevents polling');
permission='granted';await request({type:'start'});
const id=state().sites.domain.tabId;
tabs.get(id).url='https://example.com/application';now+=60000;handlers.alarm({name:'housing-watch-poll'});await flush();
assert.equal(state().sites.domain.paused,true);assert.equal(state().sites.domain.errorType,'navigated');
const priorTabs=tabs.size;await request({type:'resume',site:'domain'});assert.equal(tabs.size,priorTabs+1);assert.equal(tabs.get(id).url,'https://example.com/application');
console.log('PASS navigation away is preserved and resume creates a separate monitor');
for(const t of tabs.values())t.url='https://example.com/unchanged';
await request({type:'stop'});
const createLoadedTab=chrome.tabs.create;
chrome.tabs.create=async({url})=>{const tab={id:nextId++,url:'',pendingUrl:url,status:'loading',windowId:1};tabs.set(tab.id,tab);return tab;};
await request({type:'start'});
assert.equal(state().sites.domain.paused,false);
assert.equal(state().sites['domain-diemen'].paused,false);
console.log('PASS initial empty URL with authorized pendingUrl is loading, not navigation away');
console.log('All background tests passed (mock Chrome APIs; not an installed-extension test).');
// Controller reopening reads persisted background state; it never creates a timer.
assert.equal((await request({type:'monitoring-status'})).enabled,true);
const alarmCount=alarms.size,tabCount=tabs.size;
await request({type:'monitoring-status'});await request({type:'monitoring-status'});
assert.equal(alarms.size,alarmCount);assert.equal(tabs.size,tabCount);
const navigatedId=state().sites.domain.tabId;tabs.get(navigatedId).url='https://example.com/user-page';
const owned=Object.keys(state().sites).filter(k=>k!=='domain').map(k=>state().sites[k].tabId);
await request({type:'stop'});assert.equal((await request({type:'monitoring-status'})).status,'stopped');
assert.ok(tabs.has(navigatedId));for(const id of owned)assert.ok(!tabs.has(id));
const reloadCount=reloads.length;handlers.alarm({name:'housing-watch-poll'});await flush();assert.equal(reloads.length,reloadCount);
await import('../../outputs/Amsterdam-Housing-Watch/background.js?restart-controller-test');
assert.equal((await request({type:'monitoring-status'})).status,'stopped');assert.deepEqual([...alarms.keys()],["housing-history-midnight"]);
await request({type:'start'});const ids=Object.values(state().sites).map(s=>s.tabId);
await import('../../outputs/Amsterdam-Housing-Watch/background.js?restart-running-controller-test');
assert.equal((await request({type:'monitoring-status'})).enabled,true);assert.deepEqual([...alarms.keys()].sort(),["housing-history-midnight","housing-watch-poll"]);
assert.deepEqual(Object.values(state().sites).map(s=>s.tabId),ids);
await request({type:'stop'});
console.log('PASS popup reopen, stop tab cleanup, navigated-tab protection and stopped/running worker restart');

// Local web pages reuse the engine through a narrow, origin-checked bridge.
const localSender={url:'http://127.0.0.1:8765/gis.html',frameId:0,tab:{id:998}};
for(const sender of [{...localSender,url:'https://evil.example/gis.html'},{...localSender,url:'http://127.0.0.1:3000/gis.html'},{...localSender,frameId:1},{...localSender,url:'http://127.0.0.1:8765/other.html'}]){
 assert.ok((await request({type:'local-monitor',action:'start'},sender)).error);
 assert.equal(state().enabled,false);
}
assert.ok((await request({type:'local-monitor',action:'get-profile'},localSender)).error);
await request({type:'local-monitor',action:'start'},localSender);
assert.equal(state().enabled,true);
const bridgeTabs=tabs.size;
await request({type:'local-monitor',action:'start'},localSender);
assert.equal(tabs.size,bridgeTabs);assert.deepEqual([...alarms.keys()].sort(),["housing-history-midnight","housing-watch-poll"]);
state().profile={privateMarker:'never expose'};
state().settings.secret='never expose';
const publicState=await request({type:'local-monitor',action:'get-state'},localSender);
assert.equal(publicState.enabled,true);assert.equal(publicState.profile,undefined);assert.equal(publicState.settings.secret,undefined);
globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await (await import('node:fs/promises')).readFile(url,'utf8'))});
const spatial=await request({type:'local-monitor',action:'gis-data'},localSender);
assert.equal(spatial.source_mode,'extension');assert.ok(Array.isArray(spatial.features));
await request({type:'local-monitor',action:'stop'},localSender);
assert.equal(state().enabled,false);assert.deepEqual([...alarms.keys()],["housing-history-midnight"]);
console.log('PASS localhost bridge: origin/frame/path/action restrictions, private-data exclusion, GIS access and idempotent start/stop');

// V0 bridge is read-only even when the engine is stopped; caller isolation stays intact.
const beforeV0=structuredClone(saved),tabsBeforeV0=tabs.size,alarmsBeforeV0=alarms.size;
const v0=await request({type:'local-monitor',action:'read-v0'},localSender);
assert.equal(v0.contractVersion,'0');assert.equal(v0.monitorStatus.length,5);
assert.deepEqual(saved,beforeV0);assert.equal(tabs.size,tabsBeforeV0);assert.equal(alarms.size,alarmsBeforeV0);
assert.ok((await request({type:'local-monitor',action:'read-v0'},{...localSender,url:'https://example.com/gis.html'})).error);
assert.ok((await request({type:'housing-data-v0'},{url:'https://example.com/gis.html',frameId:0})).error);
assert.ok((await request({type:'housing-data-v0'},{url:extension+'gis.html',frameId:1})).error);
assert.equal((await request({type:'housing-data-v0'},{url:extension+'index.html#/history',frameId:0})).contractVersion,'0');
assert.ok((await request({type:'housing-data-v0'},{url:extension+'index.html',frameId:1})).error);
assert.ok((await request({type:'housing-data-v0'},{url:'https://example.com/index.html',frameId:0})).error);
const extensionV0=await request({type:'housing-data-v0'},{url:extension+'gis.html',frameId:0});
assert.equal(extensionV0.contractVersion,'0');
console.log('PASS V0 extension/local bridge reads do not write storage, create tabs or start alarms; foreign pages and frames denied');

// A new browser session restores once; verification pauses remain in place.
await request({type:'start'});state().sites.domain.paused=true;const pausedId=state().sites.domain.tabId;
const sessionData={};chrome.storage.session={get:async()=>structuredClone(sessionData),set:async v=>Object.assign(sessionData,structuredClone(v))};
const beforeSession=tabs.size;handlers.startup();await flush();assert.equal(state().sites.domain.paused,true);assert.equal(state().sites.domain.tabId,pausedId);assert.equal(tabs.size,beforeSession+4);
const restoredCount=tabs.size;handlers.startup();await flush();assert.equal(tabs.size,restoredCount);
console.log('PASS browser session restores monitors once and retains verification pause');

await request({type:'stop'});
for(const targetIds of [[],['campus'],['domain','domain']]){
 assert.ok((await request({type:'start',targetIds})).error);
 assert.equal(state().enabled,false);
}
const pageId='canvas-diemen';
const {OPTIONS}=await import('../../outputs/Amsterdam-Housing-Watch/config.js');
const initialCount=tabs.size;
const webSender={url:'https://amsterdam-housing-intelligence.housing-watch.workers.dev/',tab:{id:999},frameId:0};
assert.deepEqual(await request({type:'website-status'},webSender),{linked:false});
chrome.tabs.query=async()=>[];
await request({type:'start',targetIds:[pageId],connectWebsite:true});
assert.equal(saved.showOnAHI,true);
assert.equal((await request({type:'website-status'},webSender)).enabled,true);
assert.equal(tabs.size,initialCount+1);
assert.ok((await request({type:'start',targetIds:['domain']})).error);
const sender={url:OPTIONS[pageId].url,frameId:0,tab:{id:state().sites[pageId].tabId}};
const signal=pageSignal=>request({type:'report',site:pageId,result:{pageSignal,plans:[]}},sender);
const reviews=()=>notifications.filter(n=>n.id.includes(':review'));
await signal('noHomes');await signal('reviewOpening');await signal('reviewOpening');
assert.equal(reviews().length,1);
assert.equal(saved['housingHistoryV1:'+pageId],undefined);
assert.ok((await request({type:'housing-data-v0'},{url:extension+'index.html',frameId:0})).monitorStatus.every(m=>m.status==='OFFLINE'));
handlers.response({...sender,tabId:sender.tab.id,statusCode:403});
await flush();
assert.equal(state().sites[pageId].paused,true);
assert.equal((await signal('noHomes')).ignored,true);
const prior=reloads.length;now+=300000;handlers.alarm({name:'housing-watch-poll'});await flush();
assert.equal(reloads.length,prior);
await request({type:'stop'});
const se='student-experience';
await request({type:'start',targetIds:[se],connectWebsite:false});
assert.deepEqual(await request({type:'website-status'},webSender),{linked:false});
const card={name:'Signature',roomTypeId:'11',academicTermId:'1646',sourceId:'11_1646',remainingStudioCount:1,status:'available',bookingUrl:'https://studentexperience.com/studio-types/11?los=shortstay&academicTermId=1646'};
const partialResult={plans:[card],partial:true};
const previousHistory=structuredClone(saved['housingHistoryV1:'+se]);
const originalSound=chrome.runtime.sendMessage;
state().settings.sound=true;
chrome.runtime.sendMessage=async()=>({ok:false,error:'test unavailable sound'});
await report(se,partialResult);
assert.match(state().noticeError,/test unavailable sound/);
await report(se,partialResult);
chrome.runtime.sendMessage=originalSound;
assert.equal(reviews().length,2);
assert.equal(state().sites[se].errorType,'partial');
assert.deepEqual(saved['housingHistoryV1:'+se],previousHistory);
assert.equal((await request({type:'monitoring-status'})).rows[0].hints.length,1);
await report(se,{error:'structure',plans:[]});
assert.equal((await request({type:'monitoring-status'})).rows[0].hints.length,0);
await report(se,partialResult);
assert.equal(reviews().length,2);
const historyAfterError=structuredClone(saved['housingHistoryV1:'+se]);
const changesForTerm=()=>state().sites[se].cardChanges.filter(c=>c.id===card.sourceId);
const cleared=[];
chrome.notifications.clear=async id=>{cleared.push(id);return true;};
assert.equal(changesForTerm().length,1);
const observed=state().sites[se].cardChanges[0];
assert.equal(observed.previous,null);
now+=60000;
await report(se,{partial:true,plans:[{...card,status:'unknown',remainingStudioCount:null}]});
assert.equal(changesForTerm().length,1);
assert.equal(cleared.length,0);
now+=60000;
await report(se,{partial:true,plans:[{...card,remainingStudioCount:2}]});
assert.equal(state().sites[se].cardChanges[0].previousCount,1);
assert.equal(reviews().length,2);
const sold={...card,status:'unavailable',remainingStudioCount:0};
await report(se,{partial:true,plans:[sold]});
assert.equal(cleared.length,1);
assert.equal(cleared[0],reviews().at(-1).id);
assert.equal(state().sites[se].cardChanges[0].previous,'available');
assert.equal(state().sites[se].reviewHints.length,0);
await report(se,partialResult);
await report(se,partialResult);
assert.equal(reviews().length,3);
assert.equal(state().sites[se].cardChanges[0].previous,'unavailable');
const secondTerm={...card,sourceId:'11_1647',academicTermId:'1647',bookingUrl:card.bookingUrl.replace('1646','1647')};
await report(se,{partial:true,plans:[card,secondTerm]});
const firstNotice=reviews().at(-2).id,secondNotice=reviews().at(-1).id;
assert.notEqual(firstNotice,secondNotice);
await report(se,{partial:true,plans:[card,{...secondTerm,status:'unavailable',remainingStudioCount:0}]});
assert.equal(cleared.at(-1),secondNotice);
assert.equal(state().notificationLinks[firstNotice],card.bookingUrl);
assert.equal(reviews().length,4);
assert.deepEqual(saved['housingHistoryV1:'+se],historyAfterError);
await request({type:'stop'});
console.log('PASS selected-only monitoring, 403 pause, Canvas and partial-card review deduplication without inventory');
chrome.tabs.create=createLoadedTab;
const xior='xior-karspeldreef';
await request({type:'start',targetIds:[xior]});
const floor={name:'Example',status:'available',sourceId:'123',bookingUrl:SITES[xior].url};
const unit={...floor,sourceId:'unit_44',name:'Example · 44',roomTypeName:'Example',roomTypeId:'123',entityType:'unit',providerListingId:'44'};
const count=reviews().length;
await report(xior,{plans:[floor,unit]});
await report(xior,{plans:[floor,unit]});
assert.equal(reviews().length,count+1);
await report(xior,{error:'verification',plans:[]});
for(const result of [{error:'structure',plans:[]},{plans:[{...floor,status:'unknown'}]},{plans:[floor],partial:true},{plans:[floor,unit]}]){
 assert.equal((await report(xior,result)).ignored,true);
 assert.equal(state().sites[xior].paused,true);
 assert.equal(state().sites[xior].errorType,'verification');
}
assert.doesNotMatch(reviews().at(-1).options.message,/available/i);
const oldSample=chrome.tabs.sendMessage;
const beforeManual=reloads.length;
chrome.tabs.sendMessage=async()=>({error:'verification',plans:[]});
assert.equal((await request({type:'resume',site:xior})).paused,true);
assert.equal(state().sites[xior].paused,true);
const otherFloor={...floor,sourceId:'234',name:'New room'};
const otherUnit={...unit,name:'New room · 55',roomTypeName:'New room',sourceId:'unit_55',providerListingId:'55',roomTypeId:'234'};
chrome.tabs.sendMessage=async (id,message,options)=>{
 assert.equal(id,state().sites[xior].tabId);
 assert.equal(message.type,'read-manual-result');
 assert.equal(options.frameId,0);
 return {partial:true,plans:[otherFloor,otherUnit]};
};
assert.equal((await request({type:'resume',site:xior})).ok,true);
assert.equal(reloads.length,beforeManual);
assert.equal(state().sites[xior].paused,false);
assert.equal(state().sites[xior].errorType,'partial');
assert.equal(state().sites[xior].reviewHints[0].url,SITES[xior].url);
assert.equal(reviews().length,count+2);
await report(xior,{plans:[otherUnit,otherFloor]});
assert.equal(reviews().length,count+2);
chrome.tabs.sendMessage=oldSample;
await request({type:'stop'});
console.log('PASS Xior review hints grouped by room type without claiming confirmed availability');

// Fresh two-target scenario, independent of earlier navigation and backoff tests.
chrome.tabs.create=createLoadedTab;
state().sites={};
await request({type:'start',targetIds:['domain','domain-diemen']});
const diemen='domain-diemen';
const checkDiemen=async()=> (await request({type:'monitoring-status'})).rows.find(row=>row.id===diemen);
const otherId=state().sites.domain.tabId;
const diemenId=state().sites[diemen].tabId;
handlers.response({tabId:diemenId,url:SITES[diemen].url,statusCode:403});
await flush();
assert.deepEqual((await checkDiemen()).restriction,{stage:'document',code:403,at:now});
await report('domain',{plans:[unavailable]});
now+=60000;
const offset=reloads.length;
handlers.alarm({name:'housing-watch-poll'});await flush();
assert.deepEqual(reloads.slice(offset).map(t=>t.id),[otherId]);
const beforeRetry=reloads.length;
await request({type:'resume',site:diemen});
assert.deepEqual(reloads.slice(beforeRetry).map(t=>t.id),[diemenId]);
await report(diemen,{error:'verification',requests:[{http_status:403,url:'https://example.org/private'}],plans:[]});
assert.deepEqual((await checkDiemen()).restriction,{stage:'units',code:403,at:now});
assert.equal(state().sites[diemen].paused,true);
await request({type:'stop'});
console.log('PASS 403 cause, private URL omission, independent polling and manual retry');
await request({type:'start',targetIds:['domain']});
{
const goodAt=state().sites.domain.lastGood;
now+=10000;
await report('domain',{plans:[unavailable,{...unavailable,name:'Other',status:'unknown'}]});
assert.equal(state().sites.domain.lastGood,goodAt);
await request({type:'stop'});
const first='h2s-7even',second='h2s-java';
const groupReport=signals=>request({type:'report',site:first,result:{plans:[],signals}},
 {url:OPTIONS[first].url,frameId:0,tab:{id:state().sites[first].tabId}});
await request({type:'start',targetIds:[first]});
await groupReport({[first]:1});
await request({type:'stop'});
now+=10000;
const before=tabs.size;
await request({type:'start',targetIds:[first,second],connectWebsite:true});
assert.equal(tabs.size,before+1);
const groupRows=async()=> (await request({type:'website-status'},webSender)).rows;
assert.equal((await groupRows())[1].lastSuccess,null);
await groupReport({[first]:1,[second]:0});
assert.deepEqual((await groupRows()).map(r=>r.status),['noticeReview','pageWatch']);
const reviews=()=>state().events.filter(e=>e.kind==='review'&&e.site===second).length;
const old=reviews();
for(let i=0;i<2;i++)await groupReport({[first]:1,[second]:2});
assert.equal(reviews(),old+1);
await request({type:'stop'});
console.log('PASS mixed observation timestamp, shared directory selection, source timestamps and deduplication');
}
