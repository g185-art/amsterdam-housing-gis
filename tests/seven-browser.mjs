// Offline only. Run separately from Node mocks. No extension export or public writes.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {OPTIONS,DEFAULT_SETTINGS} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {packageExtension} from '../scripts/package-extension.mjs';
const loaded=new Map();
const ids=DEFAULT_SETTINGS.targetIds,counts=new Map(ids.map(k=>[k,0]));
assert.equal(ids.length,7);
function fixture(key){
 if(key==='domain')return '<div id="floorPlanDataContainer"><div id="FP_Detail_111"><p data-selenium-id="FloorPlanName">Offline Studio</p><div data-selenium-id="Apply_111">Not available</div></div></div>';
 if(key==='domain-diemen')return '<table id="floorPlanDataContainer"><tbody id="divFPRows"><tr><td id="FP_Image_112" data-label="Floor Plan">Offline Diemen</td><td data-label="Availability">Not available</td></tr></tbody></table>';
 if(key==='student-experience')return '<form id="filterForm"><select id="shortstay-location"><option selected value="2">Amsterdam Minervahaven</option></select></form><a class="studio" href="/studio-types/113?los=shortstay&academicTermId=123"><span class="studio-title-location">Amsterdam Minervahaven</span><span class="studio-title-type">Offline studio</span><span class="button">Sold out</span></a>';
 if(key.startsWith('xior-'))return '<form id="yardi-modal-form"><label><input name="room_type" data-room-id="114" disabled><span class="modal-room-name">Offline room</span><span class="modal-room-unavailable-badge">Not available</span></label></form>';
 return '<title>Canvas Student Amsterdam Diemen</title><body>We don’t have any homes available at the moment</body>';
}
const dir=await mkdtemp(join(tmpdir(),'ahi-offline-seven-')),ext=join(dir,'extension');
let browser;
try{
 await mkdir(ext);
 await packageExtension(resolve('outputs/Amsterdam-Housing-Watch'),join(dir,'extension.zip'));
 execFileSync('unzip',['-q',join(dir,'extension.zip'),'-d',ext]);
 browser=await chromium.launchPersistentContext(join(dir,'profile'),{headless:false,offline:true,
  args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
 await browser.route(/^https?:/,route=>{
  const req=route.request(),id=ids.find(k=>OPTIONS[k].url===req.url());
  if(!id||req.resourceType()!=='document'||req.method()!=='GET')return route.abort();
  counts.set(id,counts.get(id)+1);
  loaded.set(id,Date.now());
  return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'+fixture(id)});
 });
 const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:12000});
 const popup=await browser.newPage();
 await popup.goto(new URL('popup.html',worker.url()).href);
 await popup.waitForSelector('#status[data-state=stopped]');
 assert.deepEqual(await popup.locator('input[name=target]:checked').evaluateAll(els=>els.map(e=>e.value)),ids);
 // Attach isolated pages before navigation so Playwright can intercept first loads.
 for(const key of ids){
  const tab=await browser.newPage();
  await tab.goto(OPTIONS[key].url);
 }
 await popup.evaluate(async entries=>{
  await chrome.runtime.sendMessage({type:'settings',value:{interval:60,sound:false,campusMode:'single'}});
  const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
  const tabs=await chrome.tabs.query({});
  for(const [key,url] of entries)s.sites[key].tabId=tabs.find(t=>t.url===url).id;
  await chrome.storage.local.set({housingWatchV1:s});
 },ids.map(id=>[id,OPTIONS[id].url]));
 await popup.click('#start');
 let previous={};
 const success=r=>r.status==='healthy'&&r.lastSuccess>Math.max(loaded.get(r.id),previous[r.id]||0);
 for(let cycle=1;cycle<=3;cycle++){
  const deadline=Date.now()+(cycle===1?16000:80000);
  let rows;
  do{
   await popup.waitForTimeout(1000);
   rows=(await popup.evaluate(()=>chrome.runtime.sendMessage({type:'monitoring-status'}))).rows;
   if(rows.every(r=>counts.get(r.id)>=cycle&&success(r)))break;
  }while(Date.now()<deadline);
  console.log('offline',cycle,rows.map(r=>[r.id,counts.get(r.id),loaded.get(r.id),r.status,r.errorType,r.lastSuccess]));
  assert.equal(rows.length,7);
  assert.ok(rows.every(r=>counts.get(r.id)===cycle&&success(r)));
  assert.equal(rows.find(r=>r.id==='canvas-diemen').pageSignal,'noHomes');
  previous=Object.fromEntries(rows.map(r=>[r.id,r.lastSuccess]));
 }
 // Introduce a verification panel in one existing fixture. A manual check must
 // still finish for the others without navigating that tab or losing its pause.
 const held='xior-brinktoren';
 const tab=browser.pages().find(p=>p.url()===OPTIONS[held].url);
 await tab.evaluate(()=>document.body.insertAdjacentHTML('beforeend',
  '<div id="yardi-modal"><div class="js-yardi-turnstile-wrap">Verification</div></div>'));
 const pauseDeadline=Date.now()+10000;
 let paused=false;
 do{
  await popup.waitForTimeout(300);
  const {rows}=await popup.evaluate(()=>chrome.runtime.sendMessage({type:'monitoring-status'}));
  paused=rows.some(r=>r.id===held&&r.paused&&r.errorType==='verification');
 }while(!paused&&Date.now()<pauseDeadline);
 assert.equal(paused,true);
 await tab.evaluate(()=>document.querySelector('#yardi-modal').remove());
 await popup.waitForTimeout(1300);
 const validation=await popup.evaluate(async()=>{
  await chrome.runtime.sendMessage({type:'validate-now'});
  return (await chrome.runtime.sendMessage({type:'get-state'})).validationRun;
 });
 assert.equal(validation.status,'completed');
 assert.deepEqual(validation.skipped,[held]);
 const until=Date.now()+15000;
 let refreshed;
 do{
  await popup.waitForTimeout(500);
  const {rows}=await popup.evaluate(()=>chrome.runtime.sendMessage({type:'monitoring-status'}));
  refreshed=rows.filter(r=>r.id!==held&&counts.get(r.id)===4&&success(r));
  assert.equal(rows.find(r=>r.id===held).paused,true);
  assert.equal(counts.get(held),3);
 }while(refreshed.length<6&&Date.now()<until);
 assert.equal(refreshed.length,6);
 console.log('fresh after isolation',refreshed.map(r=>r.id));
 console.log('paused independently',validation.skipped);
 await popup.click('#stop');
 await popup.waitForSelector('#status[data-state=stopped]');
}finally{await browser?.close();await rm(dir,{recursive:true,force:true});}
