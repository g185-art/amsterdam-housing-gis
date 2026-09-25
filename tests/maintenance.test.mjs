import test from 'node:test';import assert from 'node:assert/strict';
import {TARGETS,PROVIDER_REGISTRY,officialLink} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {ACTIVE_SITES,SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {monitorSnapshot} from '../outputs/Amsterdam-Housing-Watch/monitoring/status.js';
import {NotificationService,EmailChannel,WhatsAppChannel,availabilityEvent,matches} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';
test('registry distinguishes static, archived, unavailable and actual scheduler targets',()=>{
 assert.equal(Object.keys(ACTIVE_SITES).length,5);assert.ok(SITES.campus);assert.equal(TARGETS.campus.deprecated,true);assert.equal(TARGETS['xior-brinktoren'].active,false);
 assert.equal(PROVIDER_REGISTRY.find(p=>p.id==='holland2stay').monitoringSupported,false);assert.equal(officialLink('https://evil.test', 'domain'),null);
});
test('missing samples, stopped engine and expired samples cannot look healthy',()=>{
 assert.equal(monitorSnapshot(null).status,'DISCONNECTED');assert.equal(monitorSnapshot({enabled:false}).status,'STOPPED');assert.equal(monitorSnapshot({enabled:true}).status,'DEGRADED');
 const now=Date.now(),s={enabled:true,settings:{interval:60},sites:Object.fromEntries(Object.keys(ACTIVE_SITES).map(k=>[k,{tabId:1,lastGood:now,lastChecked:now,plans:{a:{status:'unavailable',checkedAt:now}}}]))};
 assert.equal(monitorSnapshot(s,now).status,'RUNNING');assert.equal(monitorSnapshot(s,now+200000).status,'DEGRADED');s.sites.domain.plans.a.status='unknown';assert.equal(monitorSnapshot(s,now).status,'DEGRADED');
});
test('channels acknowledge configuration and isolate failures; matching excludes unknown rent',async()=>{
 const e=availabilityEvent({listing_id:'domain:1',provider:'domain',rent:500,availability_status:'available',booking_url:'https://evil.test'},'domain');assert.equal(e.rent,null);assert.equal(matches(e,{maxRent:1300}),false);assert.equal(e.applicationUrl,TARGETS.domain.applicationUrl);
 assert.deepEqual((await new NotificationService().dispatch(e)).map(r=>r.status),['not-configured','not-configured']);
 const service=new NotificationService([new EmailChannel({enabled:true,transport:{send:async()=>({accepted:true,id:'1'})}}),new WhatsAppChannel({enabled:true,transport:{send:async()=>{throw Error('offline')}}})]);
 assert.deepEqual((await service.dispatch(e)).map(r=>r.status),['accepted','failed']);
});
import fs from 'node:fs';
import {fact,propertyFacts,generalSource} from '../outputs/Amsterdam-Housing-Watch/gis/facts.js';
import {messages} from '../outputs/Amsterdam-Housing-Watch/i18n/messages.js';
import {t,getLanguage,setLanguage} from '../outputs/Amsterdam-Housing-Watch/i18n/index.js';
test('unknown facts, false values and dates retain honest verification states',()=>{
 assert.equal(fact(null,{state:'VERIFIED',source:'https://example.com'}).status,'UNKNOWN');
 assert.equal(fact(0,{state:'VERIFIED'}).status,'UNVERIFIED');assert.equal(fact(false).value,false);
 assert.equal(fact(500,{state:'VERIFIED',source:'https://example.com',verifiedAt:'2020-01-01'}).status,'STALE');
 const f=propertyFacts({id:'domain-south-east',rent_min:500,rent_max:null,availability_status:'unknown'});
 assert.equal(f.fields.rent.value,'≥ € 500');assert.equal(f.fields.rent.status,'UNVERIFIED');assert.equal(f.fields.availability.status,'UNKNOWN');assert.equal(f.verified,0);
 assert.equal(generalSource('https://www.thisisourdomain.nl/'),true);assert.equal(generalSource(TARGETS.domain.applicationUrl),false);
});
test('three languages have complete keys, persist preference and fall back to English',()=>{
 const values=new Map();globalThis.localStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 for(const [key,row] of Object.entries(messages))for(const lang of ['en','zh-CN','nl'])assert.ok(row[lang],key+':'+lang);
 assert.equal(getLanguage(),'en');setLanguage('zh-CN');assert.equal(t('start'),'开始监测');assert.equal(getLanguage(),'zh-CN');setLanguage('nl');assert.equal(t('start'),'Monitoring starten');values.set('housingLanguage','unsupported');assert.equal(getLanguage(),'en');delete globalThis.localStorage;
});
test('default entry is monitoring and sensitive application flow is retired',()=>{
 const root='outputs/Amsterdam-Housing-Watch/';const manifest=JSON.parse(fs.readFileSync(root+'manifest.json'));
 assert.equal(manifest.options_page,'dashboard.html');assert.ok(!JSON.stringify(manifest.content_scripts).includes('login-helper'));
 const html=fs.readFileSync(root+'dashboard.html','utf8');assert.ok(!html.includes('tenant-form'));assert.ok(!html.includes('profile.js'));
 const bg=fs.readFileSync(root+'background.js','utf8');assert.ok(!bg.includes('launchOpportunity'));assert.match(bg,/case 'save-profile': throw/);
 for(const file of fs.readdirSync(root+'providers').filter(n=>n.endsWith('.js')))assert.ok(!/EmailChannel|WhatsAppChannel/.test(fs.readFileSync(root+'providers/'+file,'utf8')));
});
