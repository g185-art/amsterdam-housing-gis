// Opt-in. Requires a running preview and a current, real Minervahaven card.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:4187';
const browser=await chromium.launch({executablePath:chromium.executablePath()});
try{
 const p=await browser.newPage({viewport:{width:1380,height:960}});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const response=p.waitForResponse(r=>r.url()===origin+'/api/lead');
 await p.goto(origin,{waitUntil:'domcontentloaded'});
 const card=await (await response).json();
 assert.ok(card,'Waiting for a real source observation');
 assert.deepEqual(Object.keys(card).sort(),['observedAt','remaining']);
 await p.waitForSelector('.room-lead');
 assert.equal(await p.locator('.room-lead a').getAttribute('href'),'https://studentexperience.com/studios?locationId=2&los=shortstay');
 assert.equal(await p.locator('.ahi-pin.hint').count(),1);
 assert.equal(await p.locator('.discovery-row,.ahi-pin.confirmed').count(),0);
 await p.selectOption('#language','zh-CN');
 await p.waitForTimeout(1700);
 await p.screenshot({path:'work/ahi-preview.png'});
 await p.goto(origin+'/#/monitoring');
 for(const lang of ['zh-CN','nl','en']){
  await p.setViewportSize({width:390,height:844});
  await p.selectOption('#language',lang);
  assert.equal(await p.locator('.coverage a').count(),7);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.deepEqual(errors,[]);
 console.log('Real card separate from inventory, original UTC time',new Date(card.observedAt).toISOString());
}finally{await browser.close();}
