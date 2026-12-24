// Run after building --portfolio and starting Wrangler --local --port 8893.
// Substitute only the site origin in local JS. The browser sends its own request headers.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const local='http://127.0.0.1:8893';
const site='https://amsterdam-housing-intelligence.housing-watch.workers.dev';
const endpoint=local+'/api/home-views';
const headers={'X-AHI-View':'home','Sec-Fetch-Site':'same-origin',Origin:local};
const increment=async()=>{
 const r=await fetch(endpoint,{method:'POST',headers});
 assert.equal(r.status,200);
 return (await r.json()).total;
};
const start=await increment();
assert.equal((await fetch(endpoint)).status,405);
assert.equal((await fetch(endpoint,{method:'POST',headers:{...headers,Origin:'https://example.org'}})).status,403);
const batch=await Promise.all(Array.from({length:25},increment));
assert.deepEqual(batch.sort((a,b)=>a-b),Array.from({length:25},(_,i)=>start+i+1));
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1360,height:900},serviceWorkers:'block'});
 page.setDefaultTimeout(6500);
 let hits=0;
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==local)return route.abort();
  if(u.pathname==='/website/app.js'){
   const response=await route.fetch();
   return route.fulfill({response,body:(await response.text()).replace(site,local)});
  }
  if(u.pathname==='/api/home-views'){
   hits++;
   assert.equal(req.method(),'POST');
   assert.equal(req.headers()['x-ahi-view'],'home');
   assert.equal(req.postData(),null);
   if(hits===3)return route.fulfill({status:503,body:''});
   return route.continue();
  }
  return route.continue();
 });
 await page.goto(local+'/');
 const badge=page.locator('#home-views');
 await badge.waitFor();
 assert.equal(await badge.innerText(),'Homepage views · '+(start+26).toLocaleString('en'));
 await page.fill('#search','Diemen');
 await page.selectOption('#language','zh-CN');
 assert.match(await badge.innerText(),/首页累计访问/);
 await page.goto(local+'/#/history');
 await page.goto(local+'/#/');
 await page.selectOption('#language','nl');
 assert.match(await badge.innerText(),/Paginabezoeken/);
 assert.equal(hits,1);
 await page.setViewportSize({width:375,height:800});
 await page.reload();
 await badge.waitFor();
 assert.equal(await badge.innerText(),'Paginabezoeken · '+(start+27).toLocaleString('nl'));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.goto(local+'/#/history');
 await page.reload();
 assert.equal(hits,2);
 await page.goto(local+'/#/');
 await page.reload();
 await page.waitForSelector('.building-card');
 assert.equal(hits,3);
 assert.equal(await badge.isVisible(),false);
 console.log('PASS 25 concurrent increments, homepage only, filters, translations, reload, mobile, failure fallback');
}finally{await browser.close()}
