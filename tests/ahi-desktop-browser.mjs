// Start scripts/serve-gis.mjs first. Never contact providers or a real tile service.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {websiteFixture} from './helpers/website-fixture.mjs';

const origin='http://127.0.0.1:8765/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const errors=[];
try {
 const page=await browser.newPage();
 page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const check=async()=>{
  await page.evaluate(()=>document.fonts.ready);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 };
 const shot=async name=>{
  await check();
  await page.screenshot({path:(process.env.AHI_SHOTS||'work/ahi-desktop')+'/'+name+'.png'});
 };
 for(const [width,height] of [[1280,720],[1366,768],[1440,900],[1920,1080]]){
  await page.setViewportSize({width,height});
  for(const lang of ['en','zh-CN','nl']){
   await page.goto(origin+'index.html#/');
   await page.waitForSelector('.ahi-pin');
   await page.selectOption('#language',lang);
   await page.locator('#atlas-map .leaflet-image-layer').evaluate(img=>img.decode());
   const map=await page.locator('#atlas-map').boundingBox();
   assert.ok(map.width/width>.57&&map.width/width<.63&&map.height>height*.7&&map.y+map.height<=height+1);
   await shot(width+'-'+lang);
   await page.fill('#search','Diemen');
   assert.equal(await page.locator('.ahi-pin').count(),1);
   await page.fill('#search','');
   await page.click('[data-state=budget] summary');
   await page.fill('#budget-input','1');
   assert.equal(await page.locator('.building-card,.ahi-pin').count(),0);
   await page.keyboard.press('Escape');
   await page.click('#clear-all');
   await page.selectOption('#room-filter','studioType');
   const studios=await page.locator('.building-card').count();
   assert.ok(studios>0&&studios<17);
   await page.click('#clear-all');
   await page.click('[data-building=domain-diemen] .locate-card');
   await page.waitForSelector('.ahi-pin.selected[title="OurDomain Amsterdam Diemen"]');
   const pin=page.locator('.ahi-pin').last();
   const name=await pin.getAttribute('title');
   await pin.focus();
   await pin.press('Enter');
   const selected=page.locator('.building-card[data-selected=true] h3 a');
   assert.equal(await selected.innerText(),name);
   const top=await page.locator('#building-list').evaluate(e=>e.scrollTop);
   assert.ok(top>0);
   if(width===1440&&lang==='en')await shot('linked');
   await selected.click();
   await page.waitForSelector('.detail-nav');
   await check();
   await page.click('.back-link');
   await page.waitForSelector('.ahi-pin');
   assert.equal(await selected.innerText(),name);
   assert.ok(Math.abs(await page.locator('#building-list').evaluate(e=>e.scrollTop)-top)<3);
   for(const path of ['history','alerts','monitoring','application']){
    await page.click('#navigation a[href="#/'+path+'"]');
    await page.waitForURL('**/index.html#/'+path);
    await page.waitForSelector('main h1');
    await check();
   }
   await page.click('#navigation a[href="#/"]');
   await page.click('#clear-all');
   console.log(width,height,lang,map.width,map.height,'OK');
  }
 }
 await page.click('.leaflet-top.leaflet-left .ahi-locator');
 await page.waitForSelector('#map-warning');
 await page.fill('#search','Diemen');
 assert.equal(await page.locator('.building-card').count(),1);
 await page.route('**/website/config.json',r=>r.fulfill({json:{v0Endpoint:'/fixture'}}));
 await page.route('**/fixture',r=>r.fulfill({json:websiteFixture()}));
 await page.goto(origin+'index.html#/history');
 await page.reload();
 await page.waitForSelector('.timeline tbody tr');
 await page.selectOption('#language','en');
 await page.waitForSelector('.timeline tbody tr');
 await page.selectOption('#history-sort','oldFirst');
 await shot('history-TEST');
 const download=page.waitForEvent('download');
 await page.click('#export-history');
 assert.equal(await (await download).failure(),null);
 await page.click('#navigation a[href="#/"]');
 await page.fill('#search','South East');
 await page.selectOption('#vacancy','openNow');
 const card=page.locator('[data-building=domain-south-east]');
 assert.match(await card.innerText(),/Synthetic website test type/);
 assert.match(await page.locator('.ahi-pin').innerText(),/1,200/);
 await page.selectOption('#room-filter','studioType');
 await page.click('[data-state=budget] summary');
 await page.fill('#budget-input','700');
 assert.match(await card.innerText(),/offer may differ/);
 assert.doesNotMatch(await card.innerText(),/498/);
 assert.deepEqual(errors,[]);
 console.log('Tile failure, synthetic history and export OK');
} finally {await browser.close();}
