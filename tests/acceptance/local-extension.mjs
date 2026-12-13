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
 browser=await chromium.launch({headless:false,args:flags});
 const site=await browser.newPage({viewport:{width:390,height:844}});
 await site.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await site.goto(origin);
 await site.waitForSelector('#connection.disconnected',{timeout:8000});
 for(const language of ['en','nl','zh-CN']){
  await site.selectOption('#language',language);
  assert.equal(await site.locator('.local-access a[download]').count(),1);
  assert.ok(await site.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await site.locator('.local-access summary').click();
 await fs.mkdir('work/local-extension',{recursive:true});
 await site.screenshot({path:'work/local-extension/download.png'});
 const pending=site.waitForEvent('download',{timeout:8000});
 await site.locator('.local-access a[download]').click();
 await (await pending).saveAs(zip);
 assert.deepEqual(await fs.readFile(zip),await fs.readFile('work/website-dist/website/ahi-extension.zip'));
 await site.goto(origin+'/#/monitoring');
 await site.waitForSelector('.monitor-grid');
 assert.equal(await site.locator('.local-access a[download]').count(),1);
 await browser.close();browser=null;
 execFileSync('unzip',['-q',zip,'-d',ext]);
 const manifest=JSON.parse(await fs.readFile(join(ext,'manifest.json')));
 assert.equal(manifest.version,'1.4.5');
 ctx=await chromium.launchPersistentContext(join(tmp,'profile'),{headless:false,args:[...flags,'--disable-extensions-except='+ext,'--load-extension='+ext]});
 const external=[];
 await ctx.route(/^https?:/,r=>{const req=r.request(),url=new URL(req.url());
  if(!(url.hostname==='service.pdok.nl'&&req.resourceType()==='image'))external.push([url.host,url.pathname,req.resourceType()]);
  return r.abort();});
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
 const base=new URL('.',worker.url()).href;
 const popup=await ctx.newPage();
 await popup.goto(base+'popup.html');
 await popup.waitForSelector('#status[data-state=stopped]',{timeout:8000});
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
 console.log('PASS website ZIP download, real Chromium popup → local V0, archived Canvas history, aliases, no polling');
}finally{
 await ctx?.close();await browser?.close();gateway.close();
 await fs.rm(tmp,{recursive:true,force:true});
}
