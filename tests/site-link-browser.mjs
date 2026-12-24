// Exercise the exact download in an isolated profile. No provider network traffic.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const linked=process.argv.includes('--linked-portfolio');
const dir=await mkdtemp(join(tmpdir(),'ahi-link-')),ext=linked?join(process.cwd(),'outputs/Amsterdam-Housing-Watch'):join(dir,'extension');
const url='http://127.0.0.1:4187/';
let ctx;
try{
 if(!linked)execFileSync('unzip',['-q','work/website-dist/website/ahi-extension.zip','-d',ext]);
 ctx=await chromium.launchPersistentContext(join(dir,'profile'),{headless:false,
 args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
 await ctx.route(/^https?:/,r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:12000});
 const popup=await ctx.newPage();
 await popup.goto(new URL('popup.html?welcome',worker.url()).href);
 const page=await ctx.newPage();
 page.setDefaultTimeout(12000);
 await page.goto(url);
 if(linked){
  await page.locator('.local-access h2').filter({hasText:'Website sharing off'}).waitFor();
  assert.equal(await page.locator('#get-extension').count(),0);
  assert.equal((await page.request.get(url+'website/ahi-extension.zip')).status(),404);
 }else await page.locator('.paired h2').filter({hasText:'Extension installed'}).waitFor();
 await popup.locator('#start').click();
 await popup.waitForSelector('#status:not([data-state=stopped])');
 assert.ok(await popup.locator('#site-share').isChecked());
 await page.bringToFront();
 await page.locator('.paired').filter({hasText:'Extension connected'}).waitFor();
 await popup.locator('#stop').click();
 await page.bringToFront();
 await page.locator('.paired').filter({hasText:linked?'Monitoring stopped':'Connected · start'}).waitFor();
 // Feed isolated state transitions through the real service worker and content script.
 const set=async phase=>popup.evaluate(async phase=>{
  const now=Date.now();
  const site={tabId:123,pendingSince:now-3000,sessionStart:now-5000,lastChecked:phase==='pending'?0:now,lastGood:phase==='paused'?now-90000:phase==='pending'?0:now,
   paused:phase==='paused',plans:{test:{name:'Test studio',sourceId:'1101760',status:'unavailable',checkedAt:now}}};
  await chrome.storage.local.set({housingWatchV1:{enabled:true,settings:{targetIds:['domain'],interval:60},sites:{domain:site},events:[]}});
 },phase);
 await set('pending');
 await page.locator('.building-card[data-building=domain-south-east]').filter({hasText:'Checking…'}).locator("h3 a").click();
 await page.locator('.room-card .device-check').first().waitFor();
 await set('checked');
 await page.waitForFunction(()=>document.querySelectorAll('.room-card .device-check').length===1);
 assert.doesNotMatch(await page.locator('.room-card .device-check').innerText(),/Checking/);
 const success=page.locator('.building-heading .check-times time').first();
 await success.waitFor();
 await page.locator('.building-heading .signal time').waitFor();
 const at=await popup.evaluate(async()=>(await chrome.storage.local.get('housingWatchV1')).housingWatchV1.sites.domain.lastGood);
 assert.equal(await success.getAttribute('datetime'),new Date(at).toISOString());
 assert.match(await success.innerText(),/\d+:\d+:\d+.*Amsterdam/);
 await page.reload();
 await success.waitFor();
 assert.equal(await success.getAttribute('datetime'),new Date(at).toISOString());
 await set('paused');
 await page.locator('.building-heading .availability').filter({hasText:'Paused'}).waitFor();
 if(linked){
  await page.locator('.building-heading .signal').filter({hasText:'Paused'}).waitFor();
  await page.goto(url+'#/');
  await page.selectOption('#language','zh-CN');
  const card=page.locator('[data-building="domain-south-east"].building-card .signal');
  await card.filter({hasText:'已暂停'}).waitFor();
  assert.doesNotMatch(await card.innerText(),/断连|未启动/);
  await set('checked');
  await card.filter({hasText:'已完成公寓检查'}).waitFor();
  await set('paused');
  await card.filter({hasText:'已暂停'}).waitFor();
  await page.goto(url+'#/buildings/domain-south-east');
  await page.locator('.building-heading .check-times time').first().waitFor();
 }
 assert.equal(await page.locator('.building-heading .check-times time').count(),2);
 const times=await page.locator('.building-heading .check-times time').evaluateAll(nodes=>nodes.map(n=>Date.parse(n.dateTime)));
 assert.equal(times[1]-times[0],90000);
 await popup.locator('#site-share').uncheck();
 await page.bringToFront();
 await page.waitForFunction(()=>!document.querySelector('.device-check'));
 if(linked)await page.locator('.building-heading .signal').filter({hasText:'插件未开启网站显示'}).waitFor();
 console.log('PASS installed, one-click, stop, timestamp preservation, pending, matched room, pause, disconnect');
}finally{await ctx?.close();await rm(dir,{recursive:true,force:true});}
