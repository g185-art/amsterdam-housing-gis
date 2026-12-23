// Local-only distribution smoke test. Never enable monitoring or navigate to a provider.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createGateway} from '../../staging/gateway.mjs';

const tmp=await fs.mkdtemp(join(tmpdir(),'ahi-zip-')),ext=join(tmp,'ext');
const gateway=await createGateway('work/website-dist','http://127.0.0.1:1');
const flags=['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-first-run'];
let ctx;
try{
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
 const origin='http://127.0.0.1:'+gateway.address().port;
 execFileSync('unzip',['-q','work/website-dist/website/ahi-extension.zip','-d',ext]);
 ctx=await chromium.launchPersistentContext(join(tmp,'profile'),{
  headless:!!process.env.CHROMIUM_PATH,executablePath:process.env.CHROMIUM_PATH||undefined,
  args:[...flags,'--disable-extensions-except='+ext,'--load-extension='+ext]
 });
 // Exercise the shipped content-script match. All HTTP is intercepted and
 // served from the local build, with external DNS blocked as a second guard.
 const site='https://amsterdam-housing-intelligence.housing-watch.workers.dev';
 await ctx.route(/^https?:/,async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==site)return route.abort();
  const response=await ctx.request.get(origin+url.pathname,{maxRedirects:0});
  await route.fulfill({response});
 });
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
 const page=await ctx.newPage();
 page.setDefaultTimeout(12000);
 await page.goto(site+'/#/buildings/domain-south-east');
 await page.waitForSelector('.room-card');
 await page.selectOption('#language','zh-CN');
 await page.bringToFront();
 async function fixture(key,sourceId,offset=0,errorType=null){
  await worker.evaluate(async({key,sourceId,offset,errorType})=>{
   const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
   const now=Date.now()-offset;
   s.enabled=true;
   s.settings.targetIds=[key];
   s.settings.interval=60;
   s.sites={[key]:{tabId:999,lastChecked:now,lastGood:now,errorType,
    plans:{p:{name:'Offline',sourceId,status:'available',checkedAt:now}}}};
   await chrome.storage.local.set({showOnAHI:true,housingWatchV1:s});
  },{key,sourceId,offset,errorType});
 }
 const first=page.locator('.room-card').first();
 for(const [age,error,label] of [[0,null,'可能有房'],[240000,null,'检查已过期'],[0,'network','检查失败'],[0,null,'可能有房']]){
  await fixture('domain','1101760',age,error);
  await first.getByText(label,{exact:false}).first().waitFor();
  if(age||error)assert.doesNotMatch(await first.innerText(),/可能有房/);
 }
 await page.goto(site+'/#/buildings/xior-karspeldreef');
 await fixture('xior-karspeldreef','32249');
 await page.locator('.building-heading').getByText(/已完成公寓检查/).first().waitFor();
 await first.getByText(/此房型暂无已确认结果/).waitFor();
 assert.doesNotMatch(await page.innerText('main'),/可能有房|本次未见可选入口/);
 assert.ok(await worker.evaluate(async()=>!(await chrome.alarms.get('housing-watch-poll'))));
 console.log('PASS isolated installed ZIP → website, fresh, expired, offline, recovered, Xior suppressed');
}finally{
 await ctx?.close();
 gateway.close();
 await fs.rm(tmp,{recursive:true,force:true});
}
