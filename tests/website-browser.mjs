// Real-browser acceptance against an isolated local server; no providers or notifications.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {websiteFixture} from './helpers/website-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const child=spawn(process.execPath,['scripts/serve-gis.mjs'],{cwd:root,env:{...process.env,GIS_PREVIEW_PORT:'0'},stdio:['ignore','pipe','pipe']});
let browser,staticServer;const errors=[],report=[];
try{
 const address=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server timeout')),10000);child.on('error',reject);child.once('exit',()=>reject(Error('Server exited')));child.stdout.on('data',d=>{const match=String(d).match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}});});
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 // Deterministic test of external tile failure; markers/list must remain usable.
 await context.route('https://service.pdok.nl/**',r=>r.abort());
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(address+'/');await page.waitForSelector('.building-card');
 assert.equal(await page.locator('.building-card').count(),17);
 for(const href of ['./','dashboard.html','gis.html','#/history','validation.html','dashboard.html#alerts'])assert.equal(await page.locator('#product-navigation a[href="'+href+'"]').count(),1);
 await page.locator('#navigation a[href="#/map"]').click();
 await page.waitForSelector(".atlas-map-route[data-view=map]");

 await page.waitForSelector('#atlas-map');
 assert.equal(await page.locator('#building-list').isVisible(),false);
 await page.locator('#navigation a[href="#/alerts"]').click();
 await page.waitForSelector('main a[href="dashboard.html#alerts"]');
 for(const id of ['domain-south-east','domain-diemen','se-minervahaven','xior-karspeldreef','xior-naritaweg']){
  await page.goto(address+'/#/buildings/'+id);
  await page.waitForSelector('main .detail-nav');
  assert.equal(await page.locator('main #history').count(),1);
  assert.equal(await page.locator('#apply [data-application-field]').count(),10);
  const booking=page.locator('#apply [data-application-field="application"] a').first();
  assert.match(await booking.getAttribute('href'),/^https:\/\//);
  assert.equal(await booking.getAttribute('rel'),'noopener noreferrer');
  assert.ok(await page.locator('#apply [data-evidence-status="verified"] a').count());
  if(id!=='se-minervahaven'){
   const charges=page.locator('#apply [data-application-field="charges"]');
   assert.equal(await charges.getAttribute('data-evidence-status'),'unknown');
   assert.match(await charges.innerText(),/Unknown \/ not verified/);
  }

 }
 await page.setViewportSize({width:390,height:844});
 for(const [lang,expected] of [['zh-CN','需准备的文件'],['nl','Voor te bereiden documenten'],['en','Documents to prepare']]){
  await page.locator('#language').selectOption(lang);
  assert.equal(await page.locator('#apply [data-application-field="documents"] dt').innerText(),expected);
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.setViewportSize({width:1440,height:1000});
 await page.locator('#navigation a[href="#/"]').click();
 await page.waitForSelector('.building-card');
 report.push('Unified Map and Alerts navigation and all five building details');
 await page.locator('#include-archived').check();assert.equal(await page.locator('.building-card').count(),18);
 await page.waitForSelector('#connection.disconnected');
 assert.match(await page.locator('#connection').innerText(),/Live monitoring unavailable/);
 assert.equal(await page.locator('.leaflet-marker-icon').count(),15);
 await page.locator('#search').fill('Diemen');assert.equal(await page.locator('.building-card').count(),2);
 await page.locator('#include-archived').uncheck();assert.equal(await page.locator('.building-card').count(),1);
 await page.locator('#search').fill('zz-no-building');assert.equal(await page.locator('.building-card').count(),0);await page.locator('#clear-filters').click();
 await page.locator('#provider').selectOption('domain');assert.equal(await page.locator('.building-card').count(),2);
 await page.locator('#provider').selectOption('');
 const marker=page.locator('.leaflet-marker-icon[title="OurDomain Amsterdam Diemen"]');await marker.click();
 await page.waitForSelector('.room-card');assert.match(page.url(),/#\/buildings\/domain-diemen/);
 await page.locator('.skip-link').evaluate(n=>n.click());assert.match(page.url(),/#\/buildings\/domain-diemen/);
 assert.equal(await page.locator('.room-card').count(),6);assert.equal(await page.locator('.detail-section').count(),6);
 assert.match(await page.locator('#history').innerText(),/History is unavailable/);
 const application=page.locator('.official-actions a').first();assert.match(await application.getAttribute('href'),/^https:/);
 await page.locator('[data-section="rooms"]').click();assert.match(page.url(),/#\/buildings\/domain-diemen/);
 await page.reload();await page.waitForSelector('.room-card');assert.match(await page.locator('h1').innerText(),/Diemen/);
 await page.locator('#language').selectOption('zh-CN');assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');assert.equal(await page.locator('#navigation a').first().innerText(),'住房地图');
 await page.reload();await page.waitForSelector('.room-card');assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
 await page.locator('#language').selectOption('nl');assert.equal(await page.locator('#navigation a').first().innerText(),'Woningatlas');await page.locator('#language').selectOption('en');
 await fs.mkdir(new URL('../work/website-verification/',import.meta.url),{recursive:true});
 await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:root+'work/website-verification/detail-desktop.png'});
 console.log('Acceptance stage complete');report.push('Offline catalog, archived filters, provider/search filters, markers, detail links, refresh, 3 languages and tile failure');
 await page.goto(address+'/#/monitoring');await page.waitForSelector('.monitor-building');assert.equal(await page.locator('.monitor-building').count(),5);
 await page.goto(address+'/#/history');await page.waitForSelector('#history-results');assert.match(await page.locator('#history-results').innerText(),/History is unavailable/);
 console.log('Acceptance stage complete');report.push('Disconnected monitoring and history remain navigable without fabricated inventory');
 const mobile=await context.newPage({viewport:{width:390,height:844}});mobile.on('pageerror',e=>errors.push(e.stack||e.message));await mobile.setViewportSize({width:390,height:844});await mobile.goto(address+'/');await mobile.waitForSelector('.building-card');
 assert.equal(await mobile.locator('.map-panel').isVisible(),false);await mobile.locator('[data-view="map"]').click();assert.equal(await mobile.locator('.map-panel').isVisible(),true);assert.equal(await mobile.locator('#building-list').isVisible(),false);
 await mobile.locator('[data-view="list"]').click();await mobile.locator('#search').fill('Diemen');await mobile.locator('.building-card h3 a').click();await mobile.waitForSelector('.room-card');
 for(const width of [390,320]){await mobile.setViewportSize({width,height:844});assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),`No horizontal overflow at ${width}`);}
 await mobile.setViewportSize({width:390,height:844});await mobile.evaluate(()=>window.scrollTo(0,0));await mobile.screenshot({path:root+'work/website-verification/detail-mobile.png',fullPage:true});
 console.log('Acceptance stage complete');report.push('Mobile list/map switch, detail navigation, 390px and 320px layouts');
 // A different origin/port can consume a supplied V0 endpoint without extension dependencies.
 let response=websiteFixture();response.monitorStatus.find(m=>m.monitor_id==='domain-diemen').status='ERROR';response.monitorStatus.find(m=>m.monitor_id==='student-experience').status='OFFLINE';
 const first=response.history[0];response.history=Array.from({length:65},(_,i)=>({...first,event_id:first.monitor_id+':'+(i+1),sequence:i+1}));
 await page.route('**/website/config.json',r=>r.fulfill({json:{v0Endpoint:'/test-v0'}}));
 await page.route('**/test-v0',r=>r.fulfill({json:response}));
 await page.goto(address+'/#/monitoring');await page.reload();await page.waitForSelector('#connection.connected');
 for(const status of ['verified','experimental','error','offline'])assert.ok(await page.locator('.badge.'+status).count()>0,status);
 assert.match(await page.locator('.monitor-building').filter({hasText:'South East'}).innerText(),/1 confirmed available/);
 await page.goto(address+'/#/history');await page.waitForSelector('.timeline li');assert.equal(await page.locator('.timeline li').count(),30);await page.locator('#load-more').click();assert.equal(await page.locator('.timeline li').count(),60);await page.locator('#load-more').click();assert.equal(await page.locator('.timeline li').count(),65);assert.equal(await page.locator('#load-more').count(),0);
 const building=response.history[0].building_id;await page.locator('#history-building').selectOption(building);assert.equal(await page.locator('.timeline li').count(),30);
 // A background read preserves expanded history and does not move the reader.
 await page.locator('.timeline details').first().evaluate(n=>{n.open=true;n.scrollIntoView();});
 const scroll=await page.evaluate(()=>window.scrollY);
 await page.evaluate(()=>document.getElementById('retry').click());await page.waitForSelector('#connection.connected');
 assert.equal(await page.locator('.timeline details').first().getAttribute('open'),'');
 assert.ok(Math.abs(await page.evaluate(()=>window.scrollY)-scroll)<2);
 // Partial live catalogs cannot erase the directory or its provenance.
 response={contractVersion:'0',buildings:[],monitorStatus:[],roomTypes:[],listings:[],history:[]};
 await page.goto(address+'/#/');await page.locator('#search').fill('Diemen');
 await page.locator('#search').evaluate(n=>{n.focus();n.setSelectionRange(2,4);});
 await page.evaluate(()=>document.getElementById('retry').click());await page.waitForSelector('#connection.connected');
 assert.equal(await page.locator('.building-card').count(),1);
 assert.deepEqual(await page.locator('#search').evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,document.activeElement===n]),['Diemen',2,4,true]);
 await page.locator('#search').fill('');
 await page.locator('.leaflet-control-zoom-in').click();
 const scale=await page.locator('.leaflet-control-scale-line').innerText();
 await page.evaluate(()=>document.getElementById('retry').click());await page.waitForSelector('#connection.connected');
 assert.equal(await page.locator('.building-card').count(),17);
 assert.equal(await page.locator('.leaflet-control-scale-line').innerText(),scale);
 report.push('Partial live catalog preserves static buildings; refresh preserves expanded history, scroll, search selection and map zoom');
 // A syntactically valid V0 snapshot may already be expired at the browser clock.
 response=websiteFixture(Date.now()-600000);await page.locator('#retry').click();await page.waitForSelector('#connection.connected');
 await page.goto(address+'/#/monitoring');await page.waitForSelector('.monitor-building');
 assert.match(await page.locator('.monitor-building').filter({hasText:'South East'}).innerText(),/Current availability unknown/);
 assert.ok(await page.locator('.warning').count()>0);
 await page.goto(address+'/#/history');await page.waitForSelector('#history-results');
 // Malformed or unavailable live data must remove old current availability.
 response={contractVersion:'bad'};await page.locator('#retry').click();await page.waitForSelector('#connection.disconnected');assert.match(await page.locator('#history-results').innerText(),/History is unavailable/);
 console.log('Acceptance stage complete');report.push('Injected V0: all 4 trust states, availability and expiry, full 65-event pagination, filters, malformed response fallback');
 // Retrying a failed static catalog must recover without page reload.
 const recovery=await context.newPage();let failed=true;
 await recovery.route('**/website/catalog.json',async r=>failed?r.fulfill({status:503,body:'Unavailable'}):r.continue());
 await recovery.goto(address+'/');await recovery.waitForSelector('#catalog-retry');failed=false;await recovery.locator('#catalog-retry').click();await recovery.waitForSelector('.building-card');assert.equal(await recovery.locator('.building-card').count(),17);
 console.log('Acceptance stage complete');report.push('Static catalog load failure and retry recovery');
 const build=spawnSync(process.execPath,['scripts/build-website.mjs'],{cwd:root,encoding:'utf8'});assert.equal(build.status,0,build.stderr);
 const dist=path.join(root,'work/website-dist');
 staticServer=http.createServer(async(req,res)=>{
  try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(!pathname.startsWith('/housing/'))throw Error('Outside base');
   const file=path.resolve(dist,pathname.slice('/housing/'.length)||'index.html');if(!file.startsWith(dist+path.sep))throw Error('Outside root');
   const content=await fs.readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'})[path.extname(file)]||'application/octet-stream');res.end(content);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(r=>staticServer.listen(0,'127.0.0.1',r));
 const deployed=await context.newPage();deployed.on('pageerror',e=>errors.push(e.stack||e.message));
 const deployment='http://127.0.0.1:'+staticServer.address().port+'/housing/';
 await deployed.goto(deployment+'#/buildings/domain-diemen');await deployed.waitForSelector('.room-card');
 await deployed.reload();await deployed.waitForSelector('#connection.disconnected');assert.equal(await deployed.locator('.room-card').count(),6);
 assert.equal((await deployed.request.get(deployment+'manifest.json')).status(),404);
 assert.equal((await deployed.request.get(deployment+'providers/registry.js')).status(),404);
 await deployed.locator('#navigation a[href="#/alerts"]').click();
 await deployed.waitForSelector('main h1:text-is("Alerts")');
 assert.equal(await deployed.locator('main h1').innerText(),'Alerts');
 assert.equal(await deployed.locator('main a[href="dashboard.html#alerts"]').count(),0);
 assert.equal((await deployed.request.get(deployment+'dashboard.html')).status(),404);
 await deployed.goto(deployment+'#/buildings/domain-south-east');
 await deployed.locator('#apply a[href="#/application/domain-south-east"]').click();
 await deployed.waitForSelector('#assistant-form');
 assert.equal(await deployed.locator('input[name=building]').count(),5);
 assert.equal(await deployed.locator('input[value=domain-south-east]').isChecked(),true);
 const network=[];
 deployed.on('request',r=>network.push([r.method(),r.url()]));
 for(const id of ['domain-diemen','se-minervahaven','xior-karspeldreef','xior-naritaweg'])await deployed.locator('input[value='+id+']').check();
 assert.equal(await deployed.locator('.assistant-card').count(),5);
 assert.match(await deployed.locator('.assistant-card').first().innerText(),/Current availability unknown/);
 assert.match(await deployed.locator('.assistant-card').last().innerText(),/Manual review needed/);
 await deployed.locator('.assistant-card').last().locator('summary').click();
 assert.match(await deployed.locator('.assistant-card').last().locator('[data-application-field=allocation]').innerText(),/Unknown/);
 assert.match(await deployed.locator('.assistant-card').last().locator('a.button').getAttribute('href'),/https:\/\/www.xiorstudenthousing.eu\/.*naritaweg/);
 assert.equal(await deployed.locator('.assistant-card').last().locator('a.button').getAttribute('rel'),'noopener noreferrer');
 await deployed.locator('#assistant-maxRentEur').fill('-10');
 await deployed.locator('#assistant-form button[type=submit]').click();
 assert.match(await deployed.locator('#assistant-feedback').innerText(),/Check the date and budgets/);
 await deployed.locator('#assistant-maxRentEur').fill('1200.50');
 await deployed.locator('#assistant-maxFeeEur').fill('0');
 await deployed.locator('#assistant-move-in').fill('2028-02-29');
 await deployed.locator('#assistant-mode').selectOption('AUTHORIZED_AUTOMATION_INTEREST');
 assert.match(await deployed.locator('#assistant-mode-note').innerText(),/unavailable/);
 const southeast=deployed.locator('[data-target=domain-south-east]');
 await southeast.locator('[data-item=documents]').check();
 await southeast.locator('[data-progress]').selectOption('USER_REPORTED_SUBMITTED');
 const room=southeast.locator('[data-room]');
 await room.selectOption({index:1});
 const savedRoom=await room.inputValue();
 assert.ok(savedRoom.startsWith('domain-south-east:type:'));
 assert.equal(await deployed.evaluate(()=>localStorage.getItem('housing.application-assistant')),null);
 await deployed.locator('#assistant-form button[type=submit]').click();
 assert.match(await deployed.locator('#assistant-feedback').innerText(),/Saved on this browser/);
 await deployed.reload();
 assert.equal(await deployed.locator('#assistant-maxRentEur').inputValue(),'1200.5');
 assert.equal(await deployed.locator('#assistant-maxFeeEur').inputValue(),'0');
 assert.equal(await deployed.locator('#assistant-move-in').inputValue(),'2028-02-29');
 assert.equal(await southeast.locator('[data-item=documents]').isChecked(),true);
 assert.equal(await southeast.locator('[data-progress]').inputValue(),'USER_REPORTED_SUBMITTED');
 assert.equal(await room.inputValue(),savedRoom);
 await southeast.locator('[data-progress]').selectOption('PREPARING');
 await deployed.locator('#assistant-mode').selectOption('NOTIFY_ONLY');
 assert.match(await deployed.locator('#assistant-mode-note').innerText(),/does not subscribe/);
 await deployed.locator('#assistant-form button[type=submit]').click();
 await deployed.reload();
 assert.equal(await southeast.locator('[data-progress]').inputValue(),'PREPARING');
 for(const [width,lang,label] of [[390,'zh-CN','申请助手'],[320,'nl','Aanvraagassistent'],[1440,'en','Application Assistant']]){
  await deployed.setViewportSize({width,height:844});
  await deployed.locator('#language').selectOption(lang);
  assert.equal(await deployed.locator('main h1').innerText(),label);
  assert.ok(await deployed.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await deployed.locator('#assistant-reset').click();
 assert.equal(await deployed.locator('.assistant-card').count(),0);
 assert.equal(await deployed.locator('#assistant-maxRentEur').inputValue(),'');
 assert.match(await deployed.locator('#assistant-feedback').innerText(),/cleared/);
 await deployed.evaluate(()=>localStorage.setItem('housing.application-assistant','{'));
 await deployed.reload();
 assert.match(await deployed.locator('#assistant-feedback').innerText(),/could not be read/);
 assert.ok(network.every(([method,url])=>method==='GET'&&url.startsWith(deployment)),JSON.stringify(network));
 report.push('Application Assistant: all targets, browser-local save/edit/reset, evidence, offline, three languages, 320/390px and no provider/payment requests');
 const publicV0=await context.newPage();
 publicV0.on('pageerror',e=>errors.push(e.stack||e.message));
 let apiDown=false;
 await publicV0.route('**/housing/website/config.json',r=>r.fulfill({json:{v0Endpoint:'/api/v0',allowLocalExtension:false}}));
 await publicV0.route('**/api/v0',r=>apiDown?r.fulfill({status:503,json:{error:'Data temporarily unavailable'}}):r.fulfill({json:websiteFixture(Date.now())}));
 await publicV0.goto(deployment+'#/history');
 await publicV0.waitForSelector('#connection.connected');
 await publicV0.waitForSelector('.timeline li');
 apiDown=true;
 await publicV0.locator('#retry').click();
 await publicV0.waitForSelector('#connection.disconnected');
 assert.match(await publicV0.locator('#history-results').innerText(),/History is unavailable/);
 await publicV0.locator('#navigation a[href="#/"]').click();
 await publicV0.waitForSelector('.building-card');
 report.push('Public artifact uses same-origin V0 and retains the catalog during API 503');
 report.push('Built static artifact works under /housing/ with direct detail refresh and without extension/provider files');
 assert.deepEqual(errors,[],'No browser runtime exceptions');
 await fs.writeFile(root+'work/website-verification/results.json',JSON.stringify({passed:report,errors},null,2)+'\n');console.log(JSON.stringify({passed:report,errors},null,2));
}finally{await browser?.close();if(staticServer){staticServer.closeAllConnections();await new Promise(r=>staticServer.close(r));}if(child.exitCode===null){const exit=once(child,'exit');child.kill('SIGTERM');await exit;}}
