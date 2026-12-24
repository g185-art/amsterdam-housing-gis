// Run against build-edge output or the published device site.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {propertyPhotos} from '../outputs/Amsterdam-Housing-Watch/website/property-photos.js';
const origin=process.argv.includes('--public')?'https://amsterdam-housing-intelligence.housing-watch.workers.dev':'http://127.0.0.1:4187';
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1360,height:940}});
 page.setDefaultTimeout(12000);
 await page.goto(origin+'/');
 await page.waitForSelector('.building-card');
 async function checkCards(expected){
  const rows=await page.locator('.building-card').evaluateAll(async cards=>Promise.all(cards.map(async card=>{
   const image=card.querySelector('.card-photo img');
   image.loading='eager';
   await image.decode();
   if(getComputedStyle(image).objectFit!=='contain')throw Error('Cropped photo '+card.dataset.building);
   return [card.dataset.building,image.getAttribute('src')];
  })));
  assert.equal(rows.length,expected);
  assert.equal(new Set(rows.map(([,path])=>path)).size,expected);
  for(const [id] of rows)assert.ok(!['areaPhoto','sharedPhoto','facadePhoto','streetContext','constructionPhoto'].includes(propertyPhotos[id][0].kind));
  for(const [id,path] of rows)assert.equal(path,'website/photos/'+propertyPhotos[id][0].file);
 }
 await checkCards(18);
 assert.equal(await page.locator(".card-photo summary").filter({hasText:"AI illustration"}).count(),4);
 await page.screenshot({path:'work/photo-directory.png'});
 await page.selectOption('#order','rentOrder');
 await checkCards(18);
 await page.fill('#search','Diemen');
 await checkCards(2);
 await page.fill('#search','');
 await checkCards(18);
 for(const [id,photos] of Object.entries(propertyPhotos)){
  await page.goto(origin+'/#/buildings/'+id);
  const images=page.locator('.detail-photos img');
  await images.first().waitFor();
  await images.evaluateAll(nodes=>Promise.all(nodes.map(img=>img.decode())));
  assert.deepEqual(await images.evaluateAll(nodes=>nodes.map(img=>img.getAttribute('src'))),photos.map(p=>'website/photos/'+p.file));
  for(const link of photos.flatMap(p=>[p.source,p.licenseUrl])){
   assert.ok(await page.locator('.detail-photos a').evaluateAll((nodes,url)=>nodes.some(a=>a.href===url),link));
  }
 }
 console.log('PASS 18 building cards, rent sort, Diemen search, detail images and attribution',origin);
}finally{await browser.close()}
