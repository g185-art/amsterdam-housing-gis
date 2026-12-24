// Run after build-edge. Defaults to the local preview. The public check is read-only.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const origin=process.argv.includes('--public')?'https://amsterdam-housing-intelligence.housing-watch.workers.dev':'http://127.0.0.1:4187';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
try{
 const page=await browser.newPage({viewport:{width:1360,height:940}});
 page.setDefaultTimeout(12000);
 const errors=[],api=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',req=>{if(req.url().startsWith(origin+'/api/'))api.push(req.url());});
 await page.goto(origin+'/');
 await page.waitForSelector('body[data-device-site] #get-extension');
 assert.equal(await page.locator('.building-card').count(),18);
 const href=await page.locator('#get-extension').getAttribute('href');
 const download=await page.request.get(new URL(href,page.url()).href);
 assert.equal(download.status(),200);
 assert.ok((await download.body()).equals(await readFile('work/website-dist/website/ahi-extension.zip')));
 await page.screenshot({path:'work/v156-'+(process.argv.includes('--public')?'public':'local')+'.png'});
 await page.goto(origin+'/#/monitoring');
 await page.waitForSelector('.monitor-building');
 assert.equal(await page.locator('.monitor-building').count(),18);
 const links=await page.locator('.monitor-building .source-link').evaluateAll(a=>a.map(l=>l.href));
 assert.equal(links.length,18);assert.ok(links.every(l=>l.startsWith('https://')));
 for(const lang of ['zh-CN','nl','en']){
  await page.locator('#language').selectOption(lang);
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.locator('.monitor-building').count(),18);
 }
 await page.goto(origin+'/#/atlas');
 await page.waitForSelector('.building-card');
 assert.equal(await page.locator('.building-card').count(),18);
 // Two Diemen addresses share an anchor. Compare visible labels in both axes.
 await page.evaluate(()=>document.fonts.ready);
 const pins=await page.locator('.leaflet-marker-icon[title*="Diemen"] b').evaluateAll(
  els=>els.map(el=>el.getBoundingClientRect().toJSON()));
 assert.equal(pins.length,2);
 const [a,b]=pins;
 assert.ok(pins.every(pin=>pin.width>=22&&pin.height>=22));
 assert.ok(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top,'Overlapping Diemen markers');
 for(const width of [390,320]){
  await page.setViewportSize({width,height:840});
  for(const route of ['','monitoring','history','alerts','buildings/domain-south-east']){
   await page.goto(origin+'/#/'+route);
   await page.waitForFunction(hash=>location.hash===hash,'#/'+route);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' overflow at '+width);
  }
 }
 assert.deepEqual(api,[]);assert.deepEqual(errors,[]);
 console.log('PASS',origin,'18 buildings, 18 official links, distinct pins, 3 languages, mobile, ZIP bytes, no API requests');
}finally{await browser.close();}
