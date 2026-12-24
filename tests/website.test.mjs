import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createWebsiteClient,validateSnapshot,buildingAvailability,freshMonitor,validateSubscriptionPortal} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
import {messages,languages} from '../outputs/Amsterdam-Housing-Watch/website/messages.js';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {displayState} from '../outputs/Amsterdam-Housing-Watch/website/presentation.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const catalog=JSON.parse(await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url),'utf8'));
const now=Date.parse('2026-10-15T12:00:00.000Z');
test('static website catalog is reproducible from canonical GIS and V0 without dynamic inventory',()=>{
 const result=spawnSync(process.execPath,['scripts/build-website.mjs','--check'],{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);
 assert.equal(catalog.buildings.length,18);assert.equal(catalog.buildings.filter(b=>b.latitude!==null).length,17);
 assert.equal(Object.values(catalog.profiles).filter(p=>p.monitorSupported).length,5);
 assert.equal(catalog.monitorStatus,undefined);assert.equal(catalog.listings,undefined);
 assert.ok(catalog.profiles['domain-diemen'].catalogRooms.length>0);
});
test('static catalog remains readable when optional live reader rejects; no synthetic offline rows',async()=>{
 let calls=0;const client=createWebsiteClient({location:{origin:'http://127.0.0.1:8765',pathname:'/'},fetcher:async url=>({ok:true,json:async()=>String(url).endsWith('catalog.json')?catalog:{v0Endpoint:null}}),readLive:async()=>{calls++;throw Error('disconnected');}});
 assert.equal((await client.readCatalog()).buildings.length,18);await assert.rejects(client.readLive(),/disconnected/);assert.equal(calls,1);
 assert.equal(buildingAvailability(null,'domain-diemen',now).kind,'disconnected');
});
test('V0 records validate; synthetic available counts expire without changing the original snapshot',()=>{
 const data=websiteFixture(now),before=structuredClone(data);assert.equal(validateSnapshot(data),data);
 assert.equal(buildingAvailability(data,'domain-south-east',now).kind,'available');
 assert.equal(buildingAvailability(data,'domain-diemen',now).kind,'unverified');
 assert.equal(buildingAvailability(data,'domain-south-east',now+180001).kind,'unverified');
 assert.equal(freshMonitor(data.monitorStatus[0],now-1),false);assert.deepEqual(data,before);
});
test('ERROR, OFFLINE and EXPERIMENTAL never turn raw available observations into confirmed availability',()=>{
 for(const status of ['ERROR','OFFLINE','EXPERIMENTAL']){const data=websiteFixture(now);data.monitorStatus.find(m=>m.monitor_id==='domain').status=status;
 assert.equal(buildingAvailability(data,'domain-south-east',now).kind,'unverified');}
});
test('empty or unavailable listings do not establish complete zero inventory coverage',()=>{
 const data=websiteFixture(now);data.listings=[];assert.equal(buildingAvailability(data,'domain-south-east',now).kind,'noConfirmed');
 data.monitorStatus=[];assert.equal(buildingAvailability(data,'domain-south-east',now).kind,'unavailable');
});
test('malformed responses, duplicate IDs and cross-building joins reject rather than silently dropping rows',()=>{
 let data=websiteFixture(now);data.buildings.push(data.buildings[0]);assert.throws(()=>validateSnapshot(data),/Duplicate/);
 data=websiteFixture(now);data.listings[0].building_id='missing';assert.throws(()=>validateSnapshot(data),/building join/);
 data=websiteFixture(now);data.monitorStatus.find(m=>m.monitor_id==='domain').status='ERROR';assert.throws(()=>validateSnapshot(data),/VERIFIED/);
 assert.throws(()=>validateSnapshot({contractVersion:'1'}),/Unsupported/);
});
test('configured deployment endpoint is validated through the same consumer boundary',async()=>{
 const data=websiteFixture(now),requests=[];
 const client=createWebsiteClient({fetcher:async url=>{requests.push(String(url));return {ok:true,json:async()=>String(url).endsWith('config.json')?{v0Endpoint:'https://example.test/v0'}:data};},readLive:()=>{throw Error('must not use extension');}});
 assert.deepEqual(await client.readLive(),data);assert.equal(requests.length,2);
 const invalid=createWebsiteClient({fetcher:async()=>({ok:true,json:async()=>({v0Endpoint:'http://untrusted.test/v0'})})});await assert.rejects(invalid.readLive(),/HTTPS/);
});
test('website UI imports only public consumers and presentation modules; all copy has three translations',async()=>{
 for(const name of ['app.js','map.js','messages.js']){const content=await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/'+name,import.meta.url),'utf8');assert.doesNotMatch(content,/from\s+['"][^'"]*(?:providers\/|config\.js|v0-service|v0-projection|history\/reducer|gis\/data)/);assert.doesNotMatch(content,/chrome\.(?:storage|runtime)|connectLocalMonitor/);}
 for(const [key,values] of Object.entries(messages)){assert.equal(values.length,languages.length,key);assert.ok(values.every(v=>typeof v==='string'&&v.length),key);}
});

test('subscription portal is default-off and accepts only the canonical HTTPS portal URL',async()=>{
 assert.equal(validateSubscriptionPortal(undefined),null);
 assert.equal(validateSubscriptionPortal(''),null);
 assert.equal(validateSubscriptionPortal('https://alerts.example/subscriptions'),'https://alerts.example/subscriptions');
 for(const url of ['http://alerts.example/subscriptions','//alerts.example/subscriptions','https://user:pass@alerts.example/subscriptions','https://alerts.example/subscriptions?x=1','https://alerts.example/subscriptions#verify=secret','https://alerts.example/other','https://alerts.example/subscriptions/','javascript:alert(1)'])assert.throws(()=>validateSubscriptionPortal(url));
 const client=createWebsiteClient({fetcher:async()=>new Response(JSON.stringify({subscriptionPortal:'https://alerts.example/subscriptions'}))});
 assert.equal(await client.readSubscriptionPortal(),'https://alerts.example/subscriptions');
 const disabled=createWebsiteClient({fetcher:async()=>new Response('{}')});
 assert.equal(await disabled.readSubscriptionPortal(),null);
 const bad=createWebsiteClient({fetcher:async()=>new Response(JSON.stringify({subscriptionPortal:'http://alerts.example/subscriptions'}))});
 await assert.rejects(bad.readSubscriptionPortal());
});
test('public static mode never probes the visitor extension',async()=>{
 let calls=0;const c=createWebsiteClient({location:{origin:'https://housing.example',pathname:'/'},fetcher:async()=>new Response(JSON.stringify({v0Endpoint:null})),readLive:async()=>{calls++;}});
 await assert.rejects(c.readLive(),/no public V0 endpoint/);assert.equal(calls,0);
});
test('public build removes stale files and disables extension fallback even on localhost',async()=>{
 const destination=new URL('../work/website-dist/',import.meta.url);
 await fs.mkdir(destination,{recursive:true});await fs.writeFile(new URL('.env',destination),'synthetic secret sentinel');
 const result=spawnSync(process.execPath,['scripts/build-website.mjs'],{cwd:root,encoding:'utf8',env:{...process.env,WEBSITE_V0_ENDPOINT:'https://housing.example/api/v0',WEBSITE_SUBSCRIPTIONS_URL:'https://alerts.example/subscriptions'}});assert.equal(result.status,0,result.stderr);
 await assert.rejects(fs.stat(new URL('.env',destination)));
 const config=JSON.parse(await fs.readFile(new URL('website/config.json',destination),'utf8'));
 assert.equal(config.allowLocalExtension,false);assert.equal(config.v0Endpoint,'https://housing.example/api/v0');assert.equal(config.subscriptionPortal,'https://alerts.example/subscriptions');
 await assert.rejects(fs.stat(new URL('model/v0-client.js',destination)));
 const files=await fs.readdir(destination);assert.deepEqual(files.sort(),['gis','index.html','model','navigation.css','vendor','website']);
 assert.deepEqual((await fs.readdir(new URL('gis/',destination))).sort(),['budget.js','spatial.js']);
 const {createPlanner}=await import(new URL('model/room-planner.js',destination));
 assert.equal(createPlanner(catalog).list().length,81);
 let probes=0;const client=createWebsiteClient({location:{origin:'http://127.0.0.1:8765',pathname:'/'},fetcher:async()=>new Response(JSON.stringify({...config,v0Endpoint:null})),readLive:async()=>probes++});
 await assert.rejects(client.readLive(),/no public V0 endpoint/);assert.equal(probes,0);
 const reset=spawnSync(process.execPath,['scripts/build-website.mjs'],{cwd:root,encoding:'utf8',env:{...process.env,WEBSITE_V0_ENDPOINT:'',WEBSITE_SUBSCRIPTIONS_URL:''}});assert.equal(reset.status,0,reset.stderr);
});
test('partial or empty live responses keep static facts and all catalog buildings',async()=>{
 const {websiteBuildings}=await import('../outputs/Amsterdam-Housing-Watch/model/website-client.js');
 const changed={...catalog.buildings[0],name:'Different source revision',rent_min:123};
 const extra={...catalog.buildings[0],building_id:'synthetic-extra'};
 const before=structuredClone(catalog);
 const rows=websiteBuildings(catalog,{buildings:[changed,extra]});
 assert.equal(rows.length,catalog.buildings.length+1);
 assert.deepEqual(rows.slice(0,catalog.buildings.length),catalog.buildings);
 assert.deepEqual(rows.find(b=>b.building_id===changed.building_id),catalog.buildings[0]);
 assert.deepEqual(rows.find(b=>b.building_id==='synthetic-extra'),extra);
 assert.equal(websiteBuildings(catalog,{buildings:[]}).length,18);
 assert.deepEqual(catalog,before);
});
test('rebuild removes obsolete output and excludes unlisted website files',async()=>{
 const dist=new URL('../work/website-dist/',import.meta.url);
 const extra=new URL('../outputs/Amsterdam-Housing-Watch/website/build-test-sentinel.txt',import.meta.url);
 await fs.mkdir(dist,{recursive:true});
 await fs.writeFile(new URL('obsolete-test-file.txt',dist),'obsolete');
 await fs.writeFile(extra,'must not ship',{flag:'wx'});
 try{
  const result=spawnSync(process.execPath,['scripts/build-website.mjs'],{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);
  await assert.rejects(fs.access(new URL('obsolete-test-file.txt',dist)),{code:'ENOENT'});
  await assert.rejects(fs.access(new URL('website/build-test-sentinel.txt',dist)),{code:'ENOENT'});
  await fs.access(new URL('website/app.js',dist));
 }finally{await fs.unlink(extra);}
});

test('only this extension index can read local V0, with offline guard and original freshness',async()=>{
 const original=globalThis.chrome,hostname='a'.repeat(32);
 globalThis.chrome={runtime:{id:hostname}};
 let calls=0;
 const data=websiteFixture(now);
 const client=(overrides={},flag=true)=>createWebsiteClient({
  location:{protocol:'chrome-extension:',hostname,pathname:'/index.html',...overrides},
  fetcher:async()=>Response.json({allowLocalExtension:flag}),readLive:async()=>{calls++;return data;}
 });
 try{
  const local=await client().readLive();
  assert.equal(buildingAvailability(local,'domain-south-east',now).kind,'available');
  assert.equal(buildingAvailability(local,'domain-south-east',now+180001).kind,'unverified');
  for(const c of [client({},false),client({hostname:'b'.repeat(32)}),client({pathname:'/other.html'}),client({protocol:'https:'})])
   await assert.rejects(c.readLive(),/no public V0/);
  assert.equal(calls,1);
 }finally{if(original)globalThis.chrome=original;else delete globalThis.chrome;}
});

test('Explore separates observed vacancy, explicit negatives, failures, expiry and directory coverage',()=>{
 const now=Date.now(),snapshot=websiteFixture(now),id='domain-south-east';
 const key=()=>displayState(snapshot,id,{},now).key;
 assert.equal(key(),'openNow');
 assert.equal(displayState(snapshot,id,{},now+600000).key,'expired');
 assert.equal(displayState(null,id).key,'unlinked');
 assert.equal(displayState(null,'se-ndsm').key,'reference');
 assert.equal(displayState(null,'xior-brinktoren').key,'unwatched');
 const row=snapshot.listings.find(l=>l.building_id===id);
 Object.assign(row,{current_available:false,availability_status:'unavailable'});
 assert.equal(key(),'noneSeen');
 row.observation_fresh=false;
 assert.equal(key(),'uncertain');
 snapshot.listings=[];
 assert.equal(key(),'uncertain');
 const monitor=snapshot.monitorStatus.find(m=>m.building_id===id);
 monitor.status='ERROR';
 assert.equal(key(),'uncertain');
 monitor.status='OFFLINE';
 assert.equal(key(),'unlinked');
});
