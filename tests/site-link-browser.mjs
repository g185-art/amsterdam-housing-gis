// Exercise the exact download in an isolated profile. No provider network traffic.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'ahi-link-')),ext=join(dir,'extension');
const url='http://127.0.0.1:4187/';
let ctx;
try{
 execFileSync('unzip',['-q','work/website-dist/website/ahi-extension.zip','-d',ext]);
 ctx=await chromium.launchPersistentContext(join(dir,'profile'),{headless:false,
 args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run']});
 await ctx.route(/^https?:/,r=>r.request().url().startsWith(url)?r.continue():r.abort());
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:12000});
 const popup=await ctx.newPage();
 await popup.goto(new URL('popup.html?welcome',worker.url()).href);
 const page=await ctx.newPage();
 page.setDefaultTimeout(12000);
 await page.goto(url);
 await page.getByText('Extension installed',{exact:false}).waitFor();
 await popup.locator('#site-share').check();
 await page.bringToFront();
 await page.locator('.paired').filter({hasText:'Connected · start'}).waitFor();
 // Feed isolated state transitions through the real service worker and content script.
 const set=async phase=>popup.evaluate(async phase=>{
  const now=Date.now();
  const site={tabId:123,pendingSince:now-3000,sessionStart:now-5000,lastChecked:phase==='pending'?0:now,lastGood:now,
   paused:phase==='paused',plans:{test:{name:'Test studio',sourceId:'1101760',status:'unavailable',checkedAt:now}}};
  await chrome.storage.local.set({housingWatchV1:{enabled:true,settings:{targetIds:['domain'],interval:60},sites:{domain:site},events:[]}});
 },phase);
 await set('pending');
 await page.locator('.directory a[href="#/buildings/domain-south-east"]').filter({hasText:'Checking…'}).click();
 await page.locator('.room-card .device-check').first().waitFor();
 await set('checked');
 await page.waitForFunction(()=>document.querySelectorAll('.room-card .device-check').length===1);
 assert.doesNotMatch(await page.locator('.room-card .device-check').innerText(),/Checking/);
 await set('paused');
 await page.locator('.building-heading .availability').filter({hasText:'Paused'}).waitFor();
 await popup.locator('#site-share').uncheck();
 await page.bringToFront();
 await page.waitForFunction(()=>!document.querySelector('.device-check'));
 console.log('PASS installed, opt-in, pending, matched room, pause, disconnect');
}finally{await ctx?.close();await rm(dir,{recursive:true,force:true});}
