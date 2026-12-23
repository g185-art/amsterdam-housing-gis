// Local-only distribution smoke test. Never enable monitoring or navigate to a provider.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createGateway} from '../../staging/gateway.mjs';

const tmp=await fs.mkdtemp(join(tmpdir(),'ahi-zip-')),ext=join(tmp,'ext'),zip=join(tmp,'extension.zip');
const gateway=await createGateway('work/website-dist','http://127.0.0.1:1');
const flags=['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-first-run'];
let browser,ctx;
try{
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
 const origin='http://127.0.0.1:'+gateway.address().port;
 browser=await chromium.launch({headless:!!process.env.CHROMIUM_PATH,executablePath:process.env.CHROMIUM_PATH || undefined,args:flags});
 const site=await browser.newPage({viewport:{width:390,height:844}});
 await site.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await site.goto(origin);
 await site.waitForSelector('body[data-device-site] #get-extension',{timeout:8000});
 await site.waitForSelector('.directory .watch-mode');
 for(const [key,n] of Object.entries({watchAuto:2,watchAdvert:1,watchManualOnly:3,watchNotice:12})){
  await site.selectOption('#mode-filter',key);
  assert.equal(await site.locator('.directory .watch-mode').count(),n);
 }
 await site.selectOption('#mode-filter','');
 await site.fill('#budget-input','834');await site.check('#cap-only');
 assert.equal(await site.locator('.directory .watch-mode').count(),3);
 await site.uncheck('#cap-only');await site.fill('#budget-input','');
 for(const language of ['en','nl','zh-CN']){
  await site.selectOption('#language',language);
  assert.equal(await site.locator('.local-access a[download]').count(),1);
  assert.ok(await site.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.equal(await site.locator('.local-access ol li').count(),3);
 await site.locator('.local-access summary').click();
 assert.ok(await site.locator('.local-access code').isVisible());
 assert.ok(await site.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await fs.mkdir('work/local-extension',{recursive:true});
 await site.screenshot({path:'work/local-extension/download.png'});
 const [download]=await Promise.all([site.waitForEvent('download',{timeout:20000}),site.locator('#get-extension').click({timeout:10000})]);
 await download.saveAs(zip);
 assert.deepEqual(await fs.readFile(zip),await fs.readFile('work/website-dist/website/ahi-extension.zip'));
 await site.goto(origin+'/#/monitoring');
 await site.waitForSelector('.monitor-grid');
 assert.equal(await site.locator('.local-access a[download]').count(),1);
 assert.equal(await site.locator('.monitor-building .watch-mode').count(),18);
 await site.goto(origin+'/#/buildings/se-amstel');
 await site.waitForSelector('.room-card .price-tag.historical');
 assert.equal(await site.locator('.room-card').count(),6);
 assert.ok((await site.innerText('.building-heading')).includes('834'));
 await browser.close();browser=null;
 execFileSync('unzip',['-q',zip,'-d',ext]);
 const manifest=JSON.parse(await fs.readFile(join(ext,'manifest.json')));
 assert.equal(manifest.version,'1.5.7');
 ctx=await chromium.launchPersistentContext(join(tmp,'profile'),{headless:!!process.env.CHROMIUM_PATH,executablePath:process.env.CHROMIUM_PATH || undefined,args:[...flags,'--disable-extensions-except='+ext,'--load-extension='+ext]});
 const external=[];
 await ctx.route(/^https?:/,r=>{const req=r.request(),url=new URL(req.url());
  if(!(url.hostname==='service.pdok.nl'&&req.resourceType()==='image'))external.push([url.host,url.pathname,req.resourceType()]);
  return r.abort();});
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
 const base=new URL('.',worker.url()).href;
 const welcome=ctx.pages().find(p=>p.url()===base+'popup.html?welcome')||await ctx.waitForEvent('page',{predicate:p=>p.url()===base+'popup.html?welcome',timeout:8000});
 await welcome.waitForSelector('body.welcome #status[data-state=stopped]');
 assert.equal(await welcome.locator('input[name=target]:checked').count(),7);
 await welcome.selectOption('#language','zh-CN');
 await welcome.waitForSelector('html[lang=zh-CN] #status[data-state=stopped]');
 await welcome.locator('body').screenshot({path:'work/local-extension/welcome.png'});
 await welcome.selectOption('#language','en');
 await welcome.waitForSelector('html[lang=en] #status[data-state=stopped]');
 await welcome.close();
 const popup=await ctx.newPage();
 await popup.goto(base+'popup.html');
 await popup.waitForSelector('#status[data-state=stopped]',{timeout:8000});
 assert.equal(await popup.locator('input[name=target]').count(),18);
 assert.equal(await popup.locator('input[name=target]:checked').count(),7);
 for(const input of await popup.locator('input[name=target]').all())await input.uncheck();
 await popup.click('#start');
 assert.match(await popup.innerText('#detail'),/Select at least one/);
 await popup.check('input[value=domain]');
 await popup.check('input[value=canvas-diemen]');
 assert.equal(await popup.innerText('#detail'),'');
 await popup.setViewportSize({width:364,height:600});
 assert.ok(await popup.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await popup.screenshot({path:'work/local-extension/popup.png',fullPage:true});
 const dashboard=await ctx.newPage();
 await dashboard.goto(base+'dashboard.html');
 await dashboard.waitForSelector('#selection input[name=target]');
 assert.equal(await dashboard.locator('#selection input[name=target]').count(),18);
 assert.match(await dashboard.innerText('#summary'),/targets: 7/i);
 for(const input of await dashboard.locator('#selection input[name=target]:not([value=domain])').all())await input.uncheck();
 assert.match(await dashboard.innerText('#summary'),/targets: 1/i);
 await dashboard.screenshot({path:'work/local-extension/monitor.png'});
 await dashboard.close();
 const open=ctx.waitForEvent('page',{timeout:8000});
 await popup.click('#open-listings');
 const page=await open;page.setDefaultTimeout(8000);
 await page.waitForSelector('#connection.connected');
 assert.match(await page.innerText('#connection'),/Local monitoring is off/);
 // Seed just an archived observation in the disposable profile. No polling or HTTP.
 await page.evaluate(async()=>{
  const {recordReport}=await import('./history/service.js');
  await recordReport('campus',{plans:[{name:'Offline archived studio',status:'unavailable',rent:'',sourceId:'101'}]},Date.now(),60);
 });
 await page.reload();await page.waitForSelector('.discovery-row');
 assert.match(await page.innerText('.discovery-row'),/Canvas Student Amsterdam Diemen/);
 assert.equal(await page.locator('.discovery-row .verified').count(),0);
 await page.goto(base+'index.html#/history');await page.waitForSelector('.timeline');
 assert.match(await page.innerText('.timeline'),/Canvas Student Amsterdam Diemen/);
 await page.goto(base+'index.html#/atlas');
 for(const q of ['OurCampus','Campus Diemen Zuid','Canvas Student']){
  await page.fill('#search',q);
  assert.equal(await page.locator('.building-card').count(),1);
  assert.equal(await page.locator('.building-card h3 a').getAttribute('href'),'#/buildings/campus-diemen');
 }
 await page.locator('.building-card h3 a').click();
 await page.waitForSelector('.building-heading');
 assert.match(await page.innerText('.building-heading'),/OurCampus/);
 assert.match(await page.innerText('main'),/PhD and postdoctoral/);
 await page.goto(base+'index.html#/monitoring');await page.waitForSelector('.monitor-grid');
 assert.equal(await page.locator('.monitor-building').count(),5);
 assert.deepEqual(external,[]);
 assert.ok(await page.evaluate(async()=>!(await chrome.alarms.get('housing-watch-poll'))));
 // Render a disconnected, synthetic status only in this network-isolated test
 // profile. No start command and no samples sent to the production adapter.
 await page.evaluate(async()=>{
  const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
  const now=Date.now();
  s.settings.targetIds=['canvas-diemen','student-experience'];
  s.enabled=true;
  s.sites={'canvas-diemen':{tabId:9998,lastGood:now,lastChecked:now,pageSignal:'noHomes'},
   'student-experience':{tabId:9997,lastChecked:now,errorType:'partial',reviewHints:[{name:'Offline test',url:'https://example.org/test'}]}};
  await chrome.storage.local.set({housingWatchV1:s});
 });
 await page.reload();
 await page.waitForSelector('.local-notice');
 assert.equal(await page.locator('.local-notice').count(),2);
 assert.doesNotMatch(await page.innerText('#connection'),/monitoring is off/);
 assert.doesNotMatch((await page.locator('.local-notice').allInnerTexts()).join(' '),/Not recorded/i);
 assert.equal(await page.locator('.monitor-building').count(),1);
 assert.equal(await page.locator('.local-notice .verified').count(),0);
 await page.evaluate(async()=>{
  const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
  for(const r of Object.values(s.sites)){r.lastChecked-=200000;r.lastGood=r.lastChecked;}
  await chrome.storage.local.set({housingWatchV1:s});
 });
 await page.reload();await page.waitForSelector('.local-notice');
 assert.equal(await page.locator('.local-notice').count(),1);
 assert.match(await page.innerText('.local-notice'),/status unknown/i);
 await page.evaluate(()=>chrome.runtime.sendMessage({type:'stop'}));
 assert.deepEqual(external,[]);
 console.log('PASS website ZIP download, real Chromium popup → local V0, archived Canvas history, aliases, no polling');
}finally{
 await ctx?.close();await browser?.close();gateway.close();
 await fs.rm(tmp,{recursive:true,force:true});
}
