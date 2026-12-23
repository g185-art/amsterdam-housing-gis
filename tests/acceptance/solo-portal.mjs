import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createSubscriptionAPI} from '../../cloud/email-api.js';
const portal=createSubscriptionAPI({publicOrigin:'https://alpha.invalid',rateLimit:async()=>true});
function getAsset(url){
 return new Promise(resolve=>{
  const headers={};
  portal.emit('request',{method:'GET',socket:{encrypted:true},headers:{host:'alpha.invalid'},url},{
   setHeader(k,v){headers[k]=v;},
   writeHead(status,fields){this.status=status;Object.assign(headers,fields);},
   end(body){resolve({status:this.status,headers,body});}
  });
 });
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try{
 const page=await browser.newPage({viewport:{width:320,height:680}});
 const id='domain-diemen:room-type:id:1113962';
 const targets=[{monitor_id:'domain',building_id:'domain-south-east',name:'OurDomain South East'},
  {monitor_id:'domain-diemen',building_id:'domain-diemen',name:'OurDomain Diemen',rooms:[{room_type_id:id,name:'Superior Studio 1-person max. | Furnished'}]}];
 let subscription;
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin!=='https://alpha.invalid')return route.abort();
  const path=url.pathname;
  if(req.method()==='GET'){
   return route.fulfill(await getAsset(path));
  }
  if(path==='/verify')return route.fulfill({json:{session:'simulated'}});
  if(path==='/subscriptions/targets')return route.fulfill({json:{targets,verificationEnabled:true}});
  if(path==='/subscriptions/create')subscription={...req.postDataJSON(),subscription_id:'1',enabled:true};
  if(path==='/subscriptions/update')Object.assign(subscription,req.postDataJSON());
  return route.fulfill({json:{subscriptions:subscription?[subscription]:[]}});
 });
 await page.goto('https://alpha.invalid/subscriptions#verify=fixture&building=domain-diemen');
 await page.locator('#management').waitFor();
 assert.equal(await page.locator('#subscribe button').evaluate(b=>getComputedStyle(b).minHeight),'44px');
 assert.equal(await page.locator('#target').inputValue(),'domain-diemen');
 await page.locator('#rooms input').check();
 await page.locator('#subscribe button').click();
 await page.locator('#subscriptions li').waitFor();
 assert.deepEqual(subscription.rooms,[id]);
 for(const lang of ['zh-CN','nl','en']){
  await page.locator('#language').selectOption(lang);
  assert.ok(await page.locator('#subscriptions input').isChecked());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await page.locator('#subscriptions button').first().click();
 await page.getByRole('button',{name:'Enable',exact:true}).waitFor({timeout:3000});
 assert.equal(subscription.enabled,false);
 await page.locator('#rooms input').uncheck();
 await page.locator('#subscribe button').click();
 await page.locator('#subscriptions input:not(:checked)').waitFor({timeout:3000});
 assert.deepEqual(subscription.rooms,[]);
 assert.equal(subscription.enabled,false);
 console.log('PASS 320px portal, deep link, room selection, EN/zh-CN/NL, pause (mock API)');
}finally{await browser.close();}
