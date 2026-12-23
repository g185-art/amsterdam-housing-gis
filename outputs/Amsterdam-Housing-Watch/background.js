import {dailyMaintenance,DAILY} from './history/retention.js';
import {websiteSender,siteSummary,connectOpenWebsites} from './monitoring/site-summary.js';
import {canonicalRoomId} from './model/v0-projection.js';
import {TARGETS as alertTargets} from './providers/registry.js';
import {matchesFocus,validateFocus} from './notifications/focus.js';
import {notifyHistory,LocalEmailTransport} from './notifications/history.js';
import {readV0Service} from './model/v0-service.js';
import {loadRegistry} from './gis/registry.js';
import {isLocalMonitorSender,publicMonitorState} from './monitoring/local-access.js';
import {controllerStatus} from './monitoring/controller.js';
import {diagnostics} from './monitoring/diagnostics.js';
import {notifications,availabilityEvent,formatAvailability,EmailChannel,NotificationService} from './notifications/service.js';
import {monitorSnapshot} from './monitoring/status.js';
import {getGISData,geocodeProperties} from './gis/service.js';
import {recordReport,readHistory} from './history/service.js';
import {notify} from './notifications/browser.js';
const selectedIds=s=>selection(s).filter(id=>watchKey(s,id)===id);
import {watchKey,selectedIds as selection,validateSelection,OPTIONS,WATCH_SITES as SITES, ACTIVE_SITES, DEFAULT_SETTINGS, expectedURL, targetNames} from "./config.js";
import {transition} from "./state.js";
import {readProfile,clearProfile,openRegistration} from './assist.js';

const STORE = "housingWatchV1";
const POLL = "housing-watch-poll";
const maintain=dailyMaintenance(Object.keys(SITES));
let queue = Promise.resolve();
const serialized = task => {
  const promise = queue.then(maintain).then(task);
  queue = promise.catch(console.error);
  return promise;
};
const fresh = () => ({settings:{...DEFAULT_SETTINGS}, enabled:false, sites:{}, events:[], lastTick:0, noticeError:null});
async function load() { return (await chrome.storage.local.get(STORE))[STORE] || fresh(); }
async function save(s) { await chrome.storage.local.set({[STORE]:s}); }
function siteState(s, key) { return s.sites[key] ||= {tabId:null, plans:{}, lastChecked:0, lastGood:0, nextAt:0, failures:0, paused:false, status:"未启动"}; }
function log(s, kind, site, message) {
  s.events.unshift({at:Date.now(), kind, site, message});
  s.events = s.events.slice(0, 100);
}
async function badge(s) {
  const records = selectedIds(s).filter(k=>alertTargets[k]?.status!=='experimental').map(k=>s.sites[k]).filter(Boolean);
  const bad = monitorSnapshot(s).status === 'DEGRADED';
  const available = records.some(r => Object.values(r.plans).some(p => p.status === "available"));
  const text = !s.enabled ? "停" : bad ? "!" : available ? "房" : "ON";
  await chrome.action.setBadgeText({text});
  await chrome.action.setBadgeBackgroundColor({color:bad ? "#b84a25" : "#126f61"});
}
async function validationSnapshot(s) {
  const properties=await loadRegistry();
  return {enabled:s.enabled,settings:{interval:s.settings?.interval},validationRun:s.validationRun||null,sites:s.sites,
    targets:properties.filter(p=>p.monitor_supported).map(p=>{
      const target=Object.values(ACTIVE_SITES).find(t=>t.building_id===p.id||t.building_ids?.includes(p.id));
      const observed=Object.values(s.sites?.[target?.id]?.plans||{}).map(plan=>({provider_room_type_id:plan.entityType==='unit'?(plan.providerListingId||plan.sourceId):plan.roomTypeId||plan.sourceId||null,name:plan.entityType==='unit'?(plan.name||plan.roomTypeName):plan.roomTypeName||plan.name,source_url:plan.bookingUrl||target?.url,verification_status:plan.status}));
      const registered=(p.room_types||[]).map(r=>({provider_room_type_id:r.provider_room_type_id,name:r.name,source_url:r.source_url,verification_status:r.verification_status}));
      const types=[...registered],key=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
      for(const live of observed){const index=types.findIndex(row=>live.provider_room_type_id!=null&&row.provider_room_type_id===live.provider_room_type_id||key(row.name)===key(live.name));if(index>=0)types[index]={...types[index],...live};else types.push(live);}
      if(!types.length)types.push({provider_room_type_id:null,name:'Official room-type inventory',source_url:target?.url,verification_status:'unknown'});
      return {building_id:p.id,monitor_id:target?.id||null,name:p.name,provider:p.provider,source_url:p.room_types?.[0]?.source_url||target?.url||null,room_types:types};
    })};
}
function updateValidationRun(s){
  const run=s.validationRun;if(!run||run.status!=='running')return;
  // A paused page or an active backoff will not report during this run.
  // Keep their old timestamps and make the skipped targets explicit.
  run.skipped=run.targetIds.filter(key=>{
    const r=s.sites?.[key];
    return r&&!(r.lastChecked>=run.startedAt)&&!(r.errorAt>=run.startedAt)&&
      (r.paused||(r.failures&&r.nextAt>run.startedAt));
  });
  if(run.targetIds.every(key=>{const site=s.sites?.[key];return run.skipped.includes(key)||Number(site?.lastChecked)>=run.startedAt||Number(site?.errorAt)>=run.startedAt;})){run.status='completed';run.completedAt=Date.now();}
}
async function archiveReport(s, key, result) {
  if(SITES[key]?.pageOnly)return;
  const r=siteState(s,key);
  try {
    const recorded=await recordReport(key,result,Date.now(),s.settings.interval,!!r.historyError);
    if(recorded.events.length)r.lastMeaningfulChange=Date.now();
    r.historyError=null;
    const wanted=SITES[key].discoverAll ? null : targetNames(key,s.settings);
    const complete=!result.error && (!wanted || wanted.every(name=>result.plans.some(p=>p.name===name)));
    if(complete&&alertTargets[key].status!=='experimental')s.externalAlertStatus=await notifyHistory(recorded,key,new NotificationService([
      new EmailChannel({enabled:s.settings.emailEnabled===true,transport:new LocalEmailTransport()})
    ]),{...s.settings.matchingRules,roomTypes:wanted});
  } catch(error) {
    const message=String(error.message || error);
    if(r.historyError!==message) log(s,'history-error',key,message);
    r.historyError=message;
  }
}
async function markError(s, key, type, message, pause = false, restriction=null) {
  const r = siteState(s, key);
  // Multiple DOM mutations from one page are a single failed check. Never
  // suppress a denial, or a failure after a new navigation.
  if(!pause&&type==='structure'&&r.errorType===type&&r.failures&&
     r.errorAt>=(r.pendingSince||0)&&Date.now()<r.nextAt)return;
  await archiveReport(s,key,{error:type,plans:[]});
  const first = r.failures === 0 || r.errorType !== type;
  r.failures++;
  r.errorType = type;
  r.errorAt = Date.now();
  r.restriction=restriction?{...restriction,at:r.errorAt}:null;
  r.lastChecked = r.errorAt; // Include failures that occurred before a content report.
  r.diagnostics=diagnostics({error:type,message,plans:[]});
  r.status = message;
  r.paused = pause;
  r.nextAt = Date.now() + Math.min(900, 60 * 2 ** Math.min(r.failures, 4)) * 1000;
  updateValidationRun(s);
  if (first && type!=='restricted') await notify(s, key, "error", SITES[key].name + "：" + message);
}
// Focus stays per canonical room. Browser notices must not replace a different lease.
function noticeKey(room,card){
  return card.academicTermId?room+':term:'+card.academicTermId:room;
}
// Local card evidence is separate from V0 inventory. Never infer removal
// from an absent, unknown or conflicting card. Keep only bounded, public fields.
async function trackCards(s,key,result,r,cards){
  const adapter=SITES[key];
  const oldCards=new Map((r.cardSignals||[]).map(c=>[c.id,c]));
  const confirmed=cards.concat(result.plans.filter(p=>p.status==='unavailable'&&p.entityType!=='unit'));
  for(const card of confirmed){
    const old=oldCards.get(card.sourceId),count=card.remainingStudioCount??null;
    if(card.status==='unavailable'){
      const room=canonicalRoomId(adapter.normalize(card,r.lastChecked),key,adapter.building_id);
      for(const kind of ['review','available']){
        const id=['housing',key,kind,noticeKey(room,card)].join(':');
        if(!card.bookingUrl||s.notificationLinks?.[id]!==card.bookingUrl)continue;
        delete s.notificationLinks[id];
        try{await chrome.notifications.clear(id);}catch{}
      }
    }
    if(old?.status!==card.status||old.count!==count){
      const signal={id:card.sourceId,status:card.status,count,at:r.lastChecked};
      oldCards.set(card.sourceId,signal);
      r.cardChanges=[{...signal,previous:old?.status??null,previousCount:old?.count??null},...(r.cardChanges||[])].slice(0,60);
    }
  }
  r.cardSignals=[...oldCards.values()].sort((a,b)=>b.at-a.at).slice(0,200);
}
async function reviewPartial(s,key,result,r){
  const adapter=SITES[key];
  const cards=adapter.reviewCards(result);
  const seen=new Set(r.reviewedCards||[]);
  const previousSignals=new Map((r.cardSignals||[]).map(c=>[c.id,c.status]));
  await trackCards(s,key,result,r,cards);
  for(const p of result.plans)if(p.status==='unavailable')seen.delete(p.sourceId);
  r.reviewHints=[];
  for(const card of cards){
    const room=canonicalRoomId(adapter.normalize(card,r.lastChecked),key,adapter.building_id);
    if(!matchesFocus(s.settings.focus?.[key],room))continue;
    r.reviewHints.push({name:card.name,url:card.bookingUrl,observedAt:r.lastChecked,
      remaining:card.remainingStudioCount??null,term:card.academicTermId??null});
    const priorAvailable=Object.values(r.plans).some(old=>old.sourceId===card.sourceId&&old.lastConfirmedStatus==='available');
    if(!seen.has(card.sourceId)&&(!priorAvailable||previousSignals.get(card.sourceId)==='unavailable')){
      const delivered=await notify(s,key,'review',adapter.name+' · '+card.name+' · Check the official page',card.bookingUrl,noticeKey(room,card));
      if(delivered)seen.add(card.sourceId);
    }
  }
  r.reviewedCards=[...seen].slice(-200);
  // Retry at the normal interval. No history transitions, inventory or email.
  r.status='Partial page'; r.errorType='partial'; r.failures=0;
}
async function acceptReport(s, key, result) {
  const r = siteState(s, key);
  r.lastChecked = Date.now();
  r.reviewHints=[];
  r.restriction=null;
  if(SITES[key].pageOnly){
    if(result?.error==='verification')return markError(s,key,'verification','Access restricted',true);
    if(SITES[key].group && !result?.error){
      const ids=selection(s).filter(id=>watchKey(s,id)===key);
      if(ids.some(id=>!Number.isSafeInteger(result?.signals?.[id])||result.signals[id]<0))
        return markError(s,key,'structure','Incomplete building filters');
      const previous=r.counts||{};
      r.counts=Object.fromEntries(ids.map(id=>[id,result.signals[id]]));
      for(const id of ids)if(r.counts[id]>(previous[id]||0))
        await notify(s,id,'review',SITES[id].name+' · Check official listings. No unit confirmed.',SITES[id].factsUrl);
      result={pageSignal:'noticeOnly'};
    }
    if(!['noHomes','reviewOpening','noticeOnly'].includes(result?.pageSignal)||result.error)return markError(s,key,'structure','Official page could not be confirmed');
    const previous=r.pageSignal;
    Object.assign(r,{lastGood:r.lastChecked,failures:0,errorType:null,paused:false,pageSignal:result.pageSignal,status:result.pageSignal});
    if(previous!==r.pageSignal&&r.pageSignal==='reviewOpening')await notify(s,key,'review',SITES[key].name+' · Check the official page. No unit confirmed.',SITES[key].url);
    return;
  }
  const denied=result?.requests?.find(x=>[401,403,429].includes(x.http_status));
  if(denied){
    r.sourceEvidence=null;
    return markError(s,key,'restricted','HTTP '+denied.http_status,true,{stage:'units',code:denied.http_status});
  }
  r.sourceEvidence=result?.sourceEvidence||null;
  r.diagnostics=diagnostics(result,r.lastChecked);
  if (!result || !Array.isArray(result.plans)) return markError(s, key, "structure", "返回的数据无效，不能判断空房。");
  if(result.error==='restricted')return markError(s,key,'restricted','Access restricted',true);
  if (result.error) return markError(s, key, result.error, result.message || "无法读取房源", result.error === "verification");
  if(result.partial&&!SITES[key].reviewCards) return markError(s,key,'structure','来源页面不完整，保留上次结果并暂停确认。');
  try {
    const ids=new Set();
    for(const plan of result.plans){const row=SITES[key].normalize(plan,Date.now());
      if(ids.has(row.listing_id))throw Error('Duplicate source identity');ids.add(row.listing_id);
    }
  }catch{return markError(s,key,'structure','房型数据结构无效或重复，未发送有房提醒。');}
  if(!result.plans.length) return markError(s,key,'missing-target','未读取到房型，不能判断空房。');
  if(result.partial){
    if(SITES[key].provider==='xior'&&result.plans.every(p=>p.status==='unknown'))
      return markError(s,key,'structure','No confirmed room type');
    return reviewPartial(s,key,result,r);
  }
  if(result.plans.every(p=>p.status==='unknown'))return markError(s,key,'structure','未能确认房型状态，保留上次有效观测。');
  const reopened=new Set();
  if(SITES[key].reviewCards){
    for(const signal of r.cardSignals||[])if(signal.status==='unavailable')reopened.add(signal.id);
    await trackCards(s,key,result,r,result.plans.filter(p=>p.status==='available'&&p.entityType!=='unit'));
  }
  await archiveReport(s,key,result);
  const wanted = SITES[key].discoverAll ? result.plans.map(p=>p.name) : targetNames(key, s.settings);
  const matched = SITES[key].discoverAll ? result.plans : wanted.map(name => result.plans.find(p => p.name === name));
  const notifiedRooms=new Set();
  if(SITES[key].provider==='xior'){
    // A full report may list the unit before its already-notified parent.
    for(const plan of result.plans){
      if(plan.entityType!=='unit'&&plan.status==='available'&&r.reviewedCards?.includes(plan.sourceId))
        notifiedRooms.add(canonicalRoomId(SITES[key].normalize(plan,r.lastChecked),key,alertTargets[key].building_id));
    }
  }
  // Process any intact targets even when another target disappears.
  for (const plan of matched.filter(Boolean)) {
    if (!["available","unavailable","unknown"].includes(plan.status)) continue;
    let planKey=plan.academicTermId ? plan.name+' · '+plan.academicTermId : plan.name;
    if(r.plans[planKey]?.sourceId && plan.sourceId && r.plans[planKey].sourceId!==plan.sourceId)planKey+=' · '+plan.sourceId;
    const previous=plan.sourceId ? Object.values(r.plans).find(p=>p.sourceId===plan.sourceId) : r.plans[planKey];
    if(plan.sourceId)for(const [oldKey,old] of Object.entries(r.plans))if(old.sourceId===plan.sourceId&&oldKey!==planKey)delete r.plans[oldKey];
    const {next,event:change}=transition(previous,plan);
    const event=plan.status==='available'&&reopened.has(plan.sourceId)?'available':change;
    r.plans[planKey] = {...next, checkedAt:Date.now()};
    if(r.reviewedCards?.includes(plan.sourceId)&&plan.status!=='unknown'){
      r.reviewedCards=r.reviewedCards.filter(id=>id!==plan.sourceId);
      if(event==='available')continue;
    }
    if(event==='available'){
      const listing=SITES[key].normalize(plan,Date.now());
      const room=canonicalRoomId(listing,key,alertTargets[key].building_id);
      if(!matchesFocus(s.settings.focus?.[key],room))continue;
      if(alertTargets[key].status==='experimental'){
        if(!notifiedRooms.has(room))await notify(s,key,'review',SITES[key].name+' · '+(plan.roomTypeName||plan.name),SITES[key].url,room);
        notifiedRooms.add(room);
      }else{
        const eventData=availabilityEvent(listing,key);
        await notify(s,key,event,formatAvailability(eventData),eventData.applicationUrl,noticeKey(room,plan));
      }
    }
    if (event && event!=='available') await notify(s, key, event, `${SITES[key].name}\n${plan.name}\n${event === "unknown" ? "状态无法识别，请人工查看：" : ""}${plan.evidence}${plan.rent ? " · " + plan.rent : ""}\n${plan.availableDate || "入住日期未知"}\n${plan.bookingUrl || SITES[key].url}\n${new Date(Date.now()).toISOString()}`, plan.bookingUrl || SITES[key].url);

  }
  if(SITES[key].discoverAll)for(const [name,old] of Object.entries(r.plans)){
    if(!result.plans.some(p=>old.sourceId?p.sourceId===old.sourceId:p.name===old.name))
      r.plans[name]={...transition(old,{...old,status:old.entityType==='unit'&&(result.complete_unit_types || []).includes(old.roomTypeId)?'unavailable':'unknown',evidence:'条目未包含在当前响应中；仅已成功完整读取的房型单元列表可确认下架。'}).next,checkedAt:Date.now()};
  }
  if (matched.some(p => !p)) return markError(s, key, "missing-target", "目标房型缺失；可能有筛选条件或网站改版，请检查监测页。");
  const recovered = r.failures > 0;
  r.failures = 0; r.errorType = null; r.paused = false;
  if(r.diagnostics?.status?.startsWith('monitor_ok_')&&matched.every(p=>['available','unavailable'].includes(p?.status)))r.lastGood = r.lastChecked;
  if (recovered) r.nextAt = 0;
  r.status = Object.values(r.plans).some(p => p.status === "unknown") ? "房型状态待人工确认" : "检查成功";
  if (recovered) log(s, "recovered", key, "页面已恢复，重新读取到全部目标房型。");
  updateValidationRun(s);
}
async function setupAlarm(s) {
  if (!s.enabled) { await chrome.alarms.clear(POLL); return; }
  const alarm = await chrome.alarms.get(POLL);
  if (!alarm || alarm.periodInMinutes !== s.settings.interval / 60) {
    await chrome.alarms.create(POLL, {periodInMinutes:s.settings.interval / 60});
  }
}
async function newMonitor(s, key) {
  const r = siteState(s, key);
  const tab = await chrome.tabs.create({url:SITES[key].url, active:false});
  r.tabId = tab.id; r.paused = false; r.sessionStart=Date.now(); r.pendingSince = Date.now(); r.nextAt = Date.now() + s.settings.interval * 1000;
  r.status = "正在打开专用监测页";
  // Prevent Chrome Memory Saver from voluntarily discarding dedicated tabs.
  await chrome.tabs.update(tab.id, {autoDiscardable:false});
}
async function tick(force = false, sampleExisting = false, only = null) {
  const s = await load();
  if (!s.enabled) return;
  const now = Date.now();
  const freshness = Math.max(180000, s.settings.interval * 2500);
  const interrupted = s.lastTick && now - s.lastTick > freshness;
  if (interrupted) {
    log(s, "gap", "system", "检测到运行中断；休眠或浏览器关闭期间的房源无法补查。");
  }
  s.lastTick = now;
  for (const key of selectedIds(s)) {
    const r = siteState(s, key);
    if ((only&&key!==only)||r.paused || ((!force || r.failures) && now < r.nextAt - 1500)) continue;
    let tab;
    try { tab = await chrome.tabs.get(r.tabId); }
    catch { await markError(s, key, "closed", "专用监测页已关闭，请点击恢复。", true); continue; }
    // A freshly created Chrome tab can still have an empty/about:blank URL while
    // its authorized destination is in pendingUrl. That is loading, not a user
    // navigating away. Never pause or emit an error for this normal transition.
    if (tab.status === "loading" && now - (r.pendingSince || 0) <= 45000 &&
        (expectedURL(tab.pendingUrl, key) || ((!tab.url || tab.url === "about:blank") && !tab.pendingUrl))) continue;
    if (!expectedURL(tab.url, key) || (tab.pendingUrl && !expectedURL(tab.pendingUrl, key))) {
      await markError(s, key, "navigated", "监测页已离开房型列表，为保护你的操作已暂停。请点击恢复创建新监测页。", true); continue;
    }
    try {
      if (tab.status === "loading") {
        // Back off once per navigation. Only retry the hung load at its deadline.
        if (!r.pendingSince) r.pendingSince = now;
        if (now - r.pendingSince <= 45000) continue;
        if (r.errorType !== 'network' || !(r.errorAt >= r.pendingSince)) {
          await markError(s, key, "network", "页面加载超时，正在延长重试间隔。");
          continue;
        }
      } else if (!only && !r.failures &&
                 now - (r.pendingSince || r.lastChecked || 0) <= freshness &&
                 (sampleExisting || !r.lastChecked || r.lastChecked < (r.pendingSince || 0))) {
        // After sleep reload the provider instead of re-dating a cached document.
        // A stalled content script must not hold the serialized queue indefinitely.
        let timer, result;
        try {
          result = await Promise.race([
            chrome.tabs.sendMessage(tab.id, {type:"sample"}),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Sample timeout")),15000);})
          ]);
        } finally {clearTimeout(timer);}
        await acceptReport(s, key, result);
        if (r.paused || r.failures) continue;
      }
    } catch {
      await markError(s, key, "network", "无法读取页面，可能断网或加载失败；正在延长重试间隔。");
      // Wait until the next backoff deadline before navigating.
      continue;
    }
    try {
      await chrome.tabs.reload(tab.id);
      r.pendingSince = Date.now();
      r.nextAt = Math.max(r.nextAt||0, Date.now() + s.settings.interval * 1000);
    } catch { await markError(s, key, "network", "页面刷新失败，将延后重试。"); }
  }
  updateValidationRun(s);
  await save(s); await badge(s);
}
async function command(message) {
  const s = await load();
  if(message.type==='resume'&&selection(s).includes(message.site))message.site=watchKey(s,message.site);
  switch (message.type) {
    case "get-state": return s;
    case "validation-snapshot": return validationSnapshot(s);
    case "validate-now": {
      const startedAt=Date.now(),targetIds=validateSelection(selectedIds(s));s.enabled=true;
      s.validationRun={id:crypto.randomUUID(),startedAt,status:'running',completedAt:null,targetIds};
      for(const key of targetIds){const r=siteState(s,key);if(r.paused||(r.failures&&r.nextAt>Date.now()))continue;let tab;try{tab=await chrome.tabs.get(r.tabId);}catch{}
        if(!tab||!(expectedURL(tab.url,key)||expectedURL(tab.pendingUrl,key)))try{await newMonitor(s,key);}catch{await markError(s,key,'open','监测页暂时无法打开，请重试。',false);}
        else{r.paused=false;r.nextAt=0;}}
      log(s,'validation-run','system','已开始对全部监测目标进行即时验证。');break;
    }
    case "monitoring-status": return {...controllerStatus(s),siteSummary:siteSummary(s)};
    case "get-history": {
      if(!SITES[message.site]) throw new Error('未知站点');
      const {baseline,retentionDay,lastSampleBeforeDay,...history}=await readHistory(message.site);
      if(message.export===true) return history;
      return {...history,events:history.events.slice(-100),coverage:history.coverage.slice(-30)};
    }
    case 'get-profile': return readProfile();
    case 'notification-status': return notifications.statuses();
    case 'save-profile': throw Error('Rental application collection has been retired. Apply on the official website.');
    case 'clear-profile': await clearProfile(); return {ok:true};
    case 'open-register': await openRegistration(message.site); return {ok:true};
    case 'launch-login': throw Error('Login assistance has been retired. Log in on the official website.');
    case "start":
      if(message.targetIds!==undefined){
        if(s.enabled)throw Error('Stop monitoring before changing targets');
        s.settings.targetIds=validateSelection(message.targetIds);
      }
      if(!selectedIds(s).length)throw Error('No configured targets');
      if(s.enabled){await setupAlarm(s);return {ok:true};}
      s.enabled = true;
      for (const key of selectedIds(s)) {
        const r = siteState(s, key);
        if(r.paused&&['verification','restricted'].includes(r.errorType))continue;
        let tab;
        try { tab = await chrome.tabs.get(r.tabId); } catch {}
        if (!tab || !expectedURL(tab.url, key)) {
          try {await newMonitor(s,key);} catch {await markError(s,key,"open","无法打开专用监测页，请重试。",true);}
        }
        else { r.paused = false; r.nextAt = 0; }
      }
      log(s, "start", "system", "已启动。电脑须保持唤醒、联网，Chrome 须运行。");
      break;
    case "stop":
      s.enabled = false;
      await save(s);await setupAlarm(s);
      // Close only dedicated tabs still on their authorized monitor page.
      // This also aborts content fetches and provider-owned page requests.
      for(const key of selectedIds(s)){
        const r=siteState(s,key);
        try{const tab=await chrome.tabs.get(r.tabId);
          if((!tab.pendingUrl||expectedURL(tab.pendingUrl,key))&&(expectedURL(tab.url,key)||(!tab.url||tab.url==='about:blank')&&expectedURL(tab.pendingUrl,key)))await chrome.tabs.remove(tab.id);
        }catch{}
        r.tabId=null;r.pendingSince=0;r.nextAt=0;
      }
      log(s, "stop", "system", "已停止自动刷新与房源提醒。");
      break;
    case "settings": {
      const value = message.value || {};
      if (![60,120,300].includes(value.interval) || !["single","basic","all"].includes(value.campusMode) || typeof value.sound !== "boolean") throw new Error("设置无效");
      if(value.focus!==undefined)s.settings.focus=validateFocus(value.focus);
      s.settings = {...s.settings,interval:value.interval,campusMode:value.campusMode,sound:value.sound};
      for (const key of selectedIds(s)) {
        const r = siteState(s, key);
        if(SITES[key].pageOnly)continue;
        const wanted = targetNames(key, s.settings);
        for (const name of Object.keys(r.plans)) if (!SITES[key].discoverAll && !wanted.includes(name)) delete r.plans[name];
        if(!r.failures)r.nextAt = 0;
      }
      break;
    }
    case "resume": {
      if (!s.enabled||!selectedIds(s).includes(message.site)) throw new Error("未知站点");
      const r = siteState(s, message.site);
      let tab;
      try { tab = await chrome.tabs.get(r.tabId); } catch {}
      if (!tab || !expectedURL(tab.url, message.site)) await newMonitor(s, message.site);
      else {
        if(tab.pendingUrl&&!expectedURL(tab.pendingUrl,message.site))throw Error('Page changed');
        if(r.paused&&r.errorType==='verification'&&SITES[message.site].manualResult){
          // A reload here discards the user's completed room lookup.
          if(tab.pendingUrl||tab.status!=='complete')return {ok:false,paused:true};
          let timer,result;
          try{
            result=await Promise.race([
              chrome.tabs.sendMessage(tab.id,{type:'read-manual-result'},{frameId:0}),
              new Promise(resolve=>{timer=setTimeout(()=>resolve(null),3000);})
            ]);
          }finally{clearTimeout(timer);}
          if(!result||result.error||!result.plans?.length)return {ok:false,paused:true};
          r.paused=false;
          r.nextAt=Date.now()+s.settings.interval*1000;
          await acceptReport(s,message.site,result);
          await save(s);await badge(s);void exportLocalSnapshot();
          return {ok:true};
        }
        r.paused=false;
        r.nextAt=0;
      }
      r.restriction=null;
      r.errorType=null;
      r.failures=0;
      r.sessionStart=Date.now();
      s.enabled = true;
      break;
    }
    case "test": await notify(s, "system", "test", "这是一条测试通知，不代表有房。若听到提示音，声音链路已工作。点击返回监测面板。"); break;
    case "open-site": {
      if (!SITES[message.site]) throw new Error("未知站点");
      const r = siteState(s, message.site);
      if (message.monitor && r.tabId) {
        try {
          const current=await chrome.tabs.get(r.tabId);
          if(!expectedURL(current.url,message.site)||current.pendingUrl)return {ok:false};
          const tab = await chrome.tabs.update(r.tabId, {active:true});
          await chrome.windows.update(tab.windowId, {focused:true});
          return {ok:true};
        } catch {}
      }
      if(message.monitor&&r.paused&&SITES[message.site].manualResult)return {ok:false};
      await chrome.tabs.create({url:SITES[message.site].url});
      return {ok:true};
    }
    default: throw new Error("未知操作");
  }
  if(message.type==='start' && typeof message.connectWebsite==='boolean'){
    await chrome.storage.local.set({[STORE]:s,showOnAHI:message.connectWebsite});
    if(message.connectWebsite)void connectOpenWebsites().catch(()=>console.warn('AHI: reopen the website to connect'));
  }else await save(s);
  await setupAlarm(s); await badge(s);
  if (message.type==='stop')void exportLocalSnapshot();
  // Newly opened tabs report through content.js. Avoid reloading them a second time.
  if (message.type==="resume") await tick(false,false,message.site);
  if(message.type==='validate-now') await tick(true,true);
  return {ok:true};
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if(message?.type==='website-status'){
    if(!websiteSender(sender))return false;
    chrome.storage.local.get(['showOnAHI',STORE]).then(data=>{
      respond(data.showOnAHI===true?{linked:true,...siteSummary(data[STORE])}:{linked:false});
    }).catch(()=>respond(null));
    return true;
  }
  if (message?.target === "offscreen") return false;
  if(message?.type==='housing-data-v0'){
    const allowed=['index.html','gis.html','dashboard.html','history.html','validation.html'].some(page=>sender.url?.split('#')[0]===chrome.runtime.getURL(page));
    if(!allowed||(sender.frameId!==undefined&&sender.frameId!==0)){respond({error:'V0 access denied'});return false;}
    serialized(()=>readV0Service()).then(respond,()=>respond({error:'V0 snapshot unavailable; inspect stored schema/source identities'}));return true;
  }
  if(message?.type==='local-monitor'){
    if(!isLocalMonitorSender(sender)||!['get-state','gis-data','read-v0','validation-snapshot','validate-now','start','stop','resume'].includes(message.action)){respond({error:'Local monitor access denied'});return false;}
    const task=message.action==='gis-data'?getGISData():serialized(async()=>{
      if(message.action==='get-state')return publicMonitorState(await load());
      if(message.action==='validation-snapshot')return validationSnapshot(await load());
      if(message.action==='read-v0')return readV0Service();
      return command({type:message.action==='validate-now'?'validate-now':message.action,site:message.site});
    });task.then(respond,()=>respond({error:'Local monitor request failed'}));return true;
  }
  if (['gis-data','gis-geocode'].includes(message?.type)) {
    // Geocoding must not hold the monitor's serial state queue for a network call.
    if(sender.url!==chrome.runtime.getURL('gis.html') || (sender.frameId!==undefined && sender.frameId!==0)) {
      respond({error:'GIS 操作来源无效'});return false;
    }
    const task=message.type==='gis-data'?getGISData():geocodeProperties();
    task.then(respond,error=>respond({error:String(error.message || error)}));
    return true;
  }
  serialized(async () => {
    if (['login-ready','login-result','booking-ready'].includes(message?.type)) {
      return {authorized:false,job:null}; // Retired application/login assistance.
    }
    if(message?.type === 'monitor-ready') {
      const s=await load(),key=watchKey(s,message.site);
      return {authorized:!!(s.enabled && selectedIds(s).includes(key) && !s.sites[key]?.paused && sender.frameId===0 && sender.tab?.id===s.sites[key]?.tabId && expectedURL(sender.url,key))};
    }
    if (message?.type === "report") {
      const s = await load();
      const key = watchKey(s,message.site);
      if (!s.enabled || !selectedIds(s).includes(key) || (s.sites[key]?.paused&&s.sites[key]?.errorType!=='verification') || sender.frameId !== 0 || sender.tab?.id !== s.sites[key]?.tabId || !expectedURL(sender.url, key)) return {ignored:true};
      // Xior can redraw its template while verification is pending. Only an
      // explicit resume may restart that check, never a late DOM mutation.
      if(s.sites[key]?.paused&&SITES[key].provider==='xior')return {ignored:true};
      // Other providers may report after manual verification.
      await acceptReport(s, key, message.result);
      updateValidationRun(s);
      await save(s); await badge(s);
      void exportLocalSnapshot();
      return {ok:true};
    }
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) throw new Error("操作来源无效");
    return command(message);
  }).then(respond, error => respond({error:String(error.message || error)}));
  return true;
});
let exporting=false,exportAgain=false;
async function exportLocalSnapshot(){
 if(exporting){exportAgain=true;return;}
 exporting=true;
 try{
  do{exportAgain=false;await sendLocalSnapshot();}while(exportAgain);
 }catch{console.warn('Local export storage unavailable');}
 finally{exporting=false;}
}
async function sendLocalSnapshot() {
  if (!(await chrome.storage.local.get('housingSnapshotEnabled')).housingSnapshotEnabled) return;
  const attemptedAt=new Date().toISOString();let stage='projection';
  try {
    const snapshot=await serialized(()=>readV0Service());
    stage='receiver';
    // Replay the latest durable opening per listing until superseded. Never export the history archive.
    const openings=new Map();
    for(const event of snapshot.history){
      if(['NEW_LISTING','LISTING_RETURNED'].includes(event.type)&&event.after==='available')
        openings.set(event.listing_id,event);
    }
    snapshot.history=[...openings.values()];
    const response=await fetch('http://127.0.0.1:8766/ingest', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot),signal:AbortSignal.timeout(10000)});
    if(!response.ok) throw Error('snapshot service rejected export');
    await chrome.storage.local.set({housingSnapshotStatus:{last_attempt_at:attemptedAt,last_export_at:new Date().toISOString(),error:null}});
  } catch(error) {const previous=(await chrome.storage.local.get('housingSnapshotStatus')).housingSnapshotStatus||{};await chrome.storage.local.set({housingSnapshotStatus:{...previous,last_attempt_at:attemptedAt,error:stage==='receiver'?'receiver_unavailable_or_rejected':'projection_failed'}});}
}
chrome.alarms.onAlarm.addListener(alarm => { if(alarm.name===DAILY) serialized(()=>{}); if (alarm.name === POLL) serialized(() => tick()); if(alarm.name==='housing-snapshot') exportLocalSnapshot(); });
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.notifications.onClicked.addListener(async id => {
  const key = id.split(":")[1];
  if (SITES[key]) {const s=await load();const candidate=s.notificationLinks?.[id];
    let url=SITES[key].url;
    try {const u=new URL(candidate),base=new URL(url);if(u.protocol==='https:'&&!u.username&&!u.password&&(u.origin===base.origin||/^[a-z0-9-]+\.securerc\.co\.uk$/.test(u.hostname)))url=u.href;}catch{}
    await chrome.tabs.create({url});
  }
  else await chrome.runtime.openOptionsPage();
});
// Observe HTTP status only for the selected dedicated page. Never collect headers or bodies.
chrome.webRequest?.onCompleted.addListener(({tabId,url,statusCode})=>{
 if(![401,403,429].includes(statusCode))return;
 serialized(async()=>{
  const s=await load();
  if(!s.enabled)return;
  const id=selectedIds(s).find(k=>s.sites[k]?.tabId===tabId&&expectedURL(url,k));
  if(!id||s.sites[id].paused)return;
  await markError(s,id,'restricted','HTTP '+statusCode,true,{stage:'document',code:statusCode});
  await save(s);await badge(s);void exportLocalSnapshot();
 });
},{urls:Object.values(OPTIONS).map(t=>new URL(t.url).origin+'/*').filter((v,i,a)=>a.indexOf(v)===i),types:['main_frame']});
chrome.tabs.onRemoved.addListener(id => serialized(async () => {
  const s = await load();
  if (!s.enabled) return;
  for (const key of selectedIds(s)) if (s.sites[key]?.tabId === id && !s.sites[key].paused) await markError(s, key, "closed", "专用监测页已关闭，请在面板点击恢复。", true);
  await save(s); await badge(s);
}));
chrome.runtime.onInstalled.addListener(details => serialized(async () => {
  const s = await load(); await save(s); await setupAlarm(s); await badge(s);
  if(details?.reason==='install')await chrome.tabs.create({url:chrome.runtime.getURL('popup.html?welcome')});
}));
async function restoreBrowserSession() {
  // session storage survives service-worker suspension, but is cleared on browser restart.
  const area=chrome.storage.session;
  if(area?.get && (await area.get('housingBrowserSessionReady')).housingBrowserSessionReady) return;
  const s=await load();
  if(s.enabled){
    for(const key of selectedIds(s)){
      // A verification pause is intentional and must survive a restart.
      if(s.sites?.[key]?.paused) continue;
      try {await newMonitor(s,key);} catch {await markError(s,key,'open','无法打开专用监测页，请重试。',true);}
    }
    log(s,'restart','system','Chrome 会话已重启；关闭期间无法监测。');
    await save(s);
  }
  if(area?.set) await area.set({housingBrowserSessionReady:true});
  await badge(s);
}
chrome.runtime.onStartup.addListener(() => serialized(restoreBrowserSession));
serialized(async () => {
  // Tenant profile data stays in extension pages/background, never generally
  // readable by content scripts. Login jobs release only one authorized email.
  if(chrome.storage.local.setAccessLevel)await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  if(chrome.storage.session?.setAccessLevel)await chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  if(chrome.storage.session?.get) await restoreBrowserSession();
  const s = await load(); await setupAlarm(s);
  if((await chrome.storage.local.get('housingSnapshotEnabled')).housingSnapshotEnabled) await chrome.alarms.create('housing-snapshot',{periodInMinutes:1});
});
