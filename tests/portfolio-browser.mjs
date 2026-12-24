// Run with node scripts/build-edge.mjs --portfolio and node scripts/preview.mjs.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs';
const url='http://127.0.0.1:4187';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1360,height:900}});
 page.setDefaultTimeout(5000);
 const requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const target=new URL(route.request().url());
  if(target.origin!==url)return route.abort();
  if(target.pathname.startsWith('/api/'))requests.push(target.pathname);
  return route.continue();
 });
 await page.goto(url);
 await page.waitForSelector('.building-card');
 assert.equal(await page.locator('.building-card').count(),18);
 for(const key of ['website/ahi-extension.zip','api/lead'])assert.equal((await page.request.get(url+'/'+key)).status(),404);
 assert.equal(await page.locator('#get-extension').count(),0);
 async function capture(name){
  if(!process.argv.includes('--screenshots'))return;
  fs.mkdirSync('screenshots',{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:'screenshots/'+name+'.png'});
 }
 await page.evaluate(()=>Promise.all([...document.images].filter(i=>i.complete).map(i=>i.decode().catch(()=>{}))));
 await capture('homepage');
 for(const [lang,heading] of [['en','Independent student project'],['zh-CN','独立学生项目声明'],['nl','Onafhankelijk studentenproject']]){
  await page.selectOption('#language',lang);
  await page.locator('.menu summary').click();
  await page.locator('.menu [data-notice]').click();
  const notice=page.locator('dialog[open]');
  assert.equal(await notice.locator('h2').innerText(),heading);
  assert.equal(await notice.locator('p').count(),6);
  if(lang==='en')await capture('disclaimer');
  await notice.locator('button').click();
  assert.equal(await page.locator('dialog[open]').count(),0);
 }
 await page.selectOption('#language','en');
 for(const route of ['monitoring','history']){
  await page.goto(url+'/#/'+route);
  await page.locator('.local-access').first().waitFor();
  assert.match(await page.locator('.local-access').first().innerText(),/monitoring off/);
  await capture(route);
 }
 assert.deepEqual(requests,[]);
 assert.deepEqual(errors,[]);
 console.log('PASS portfolio directory, three languages, notice, monitoring off, no ZIP or local lead API');
}finally{await browser.close()}
