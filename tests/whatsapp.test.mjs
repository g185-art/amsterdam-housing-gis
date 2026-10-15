import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SubscriptionStore,SubscriptionDispatcher} from '../scripts/email-subscriptions.mjs';
import {createRelay} from '../scripts/email-relay.mjs';

const phone='+31612345678';
const event=overrides=>({id:'history:wa:1',monitor_id:'domain',type:'AVAILABILITY_DETECTED',availability:'available',provider:'domain',property:'OurDomain South East',roomType:'Standard Studio',rent:null,propertyUrl:'https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx',detectedAt:new Date().toISOString(),...overrides});
async function setup(fn){
 const dir=await mkdtemp(join(tmpdir(),'housing-whatsapp-'));
 const store=new SubscriptionStore(join(dir,'s.json'),{now:()=>Date.now()-30000});
 try{const session=await store.verify((await store.challenge('test@example.invalid')).token);await fn({dir,store,session});}
 finally{await rm(dir,{recursive:true,force:true});}
}
async function provePhone(store,session,number=phone){
 const challenge=await store.challengeWhatsApp(session,number,true);
 return store.verifyWhatsApp(session,number,challenge.code);
}
const both={email_enabled:true,whatsapp_enabled:true,whatsapp_number:phone,whatsapp_consent:true};

test('WhatsApp requires explicit consent, E.164 and single-use possession proof before enabling',()=>setup(async({store,session,dir})=>{
 const s=await store.subscribe(session,'domain');
 await assert.rejects(store.preferences(session,s.subscription_id,both));
 await assert.rejects(store.challengeWhatsApp(session,phone,false));
 for(const bad of ['0612345678','31612345678','+0123456789','+31xxx','+123','+316123456789012345'])await assert.rejects(store.challengeWhatsApp(session,bad,true));
 const challenge=await store.challengeWhatsApp(session,'+31 6 1234 5678',true);
 assert.match(challenge.code,/^\d{6}$/);
 const persisted=JSON.parse(await readFile(join(dir,'s.json'),'utf8')).phone_challenges[0];
 assert.equal(persisted.code,undefined);assert.match(persisted.hash,/^[a-f0-9]{64}$/);assert.notEqual(persisted.hash,challenge.code);
 await assert.rejects(store.verifyWhatsApp(session,phone,'wrong'));
 await store.verifyWhatsApp(session,phone,challenge.code);
 await assert.rejects(store.verifyWhatsApp(session,phone,challenge.code));
 const updated=await store.preferences(session,s.subscription_id,both);
 assert.equal(updated.whatsapp_number,phone);assert.ok(updated.whatsapp_verified_at);assert.ok(updated.whatsapp_opted_in_at);
 assert.equal(updated.subscribed_at,s.subscribed_at);
 const stranger=await store.verify((await store.challenge('other@example.invalid')).token);
 await assert.rejects(store.preferences(stranger,s.subscription_id,both));
}));

test('phone verification expires and bounds guesses and requests',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'phone-expiry-'));let now=Date.now();
 const store=new SubscriptionStore(join(dir,'s.json'),{now:()=>now});
 try{
 const session=await store.verify((await store.challenge('test@example.invalid')).token);
 const c=await store.challengeWhatsApp(session,phone,true);
 await assert.rejects(store.challengeWhatsApp(session,phone,true));
 for(let i=0;i<5;i++)await assert.rejects(store.verifyWhatsApp(session,phone,'000000'));
 await assert.rejects(store.verifyWhatsApp(session,phone,c.code));
 now+=61000;const c2=await store.challengeWhatsApp(session,phone,true);
 now+=11*60000;await assert.rejects(store.verifyWhatsApp(session,phone,c2.code));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('per-target channels match, preserve legacy Email FIFO, and suppress duplicate events per channel',()=>setup(async({store,session})=>{
 const s=await store.subscribe(session,'domain');await provePhone(store,session);
 await store.preferences(session,s.subscription_id,both);
 const emailOnlySession=await store.verify((await store.challenge('email@example.invalid')).token);
 const emailOnly=await store.subscribe(emailOnlySession,'domain');
 await store.subscribe(session,'domain-diemen');
 assert.equal((await store.subscribe(session,'domain')).subscription_id,s.subscription_id);
 const sent=[];
 const dispatcher=channel=>new SubscriptionDispatcher(store,{streamId:'v0',channel,send:async(e,row)=>{sent.push([channel,row.subscription_id]);return {accepted:true,id:channel+'-receipt'};}});
 const e=event();const email=dispatcher('email'),wa=dispatcher('whatsapp');
 await Promise.all([email.send(e),wa.send(e)]);
 assert.deepEqual(sent.filter(x=>x[0]==='email').map(x=>x[1]),[s.subscription_id,emailOnly.subscription_id]);
 assert.deepEqual(sent.filter(x=>x[0]==='whatsapp').map(x=>x[1]),[s.subscription_id]);
 await Promise.all([dispatcher('email').send(e),dispatcher('whatsapp').send(e)]);assert.equal(sent.length,3);
 const records=await store.transact(db=>Object.values(db.deliveries));
 assert.equal(records.length,3);assert.ok(records.every(r=>r.status==='SENT'&&r.history_event_id===e.id&&r.attempted_at&&r.provider_message_id));
 await store.preferences(session,s.subscription_id,{...both,whatsapp_enabled:false});
 await wa.send(event({id:'history:wa:2'}));assert.equal(sent.length,3);
 await store.preferences(session,s.subscription_id,{...both,email_enabled:false});
 await email.send(event({id:'history:wa:3'}));
 assert.deepEqual(sent.at(-1),['email',emailOnly.subscription_id]);
}));

test('unsafe availability never dispatches WhatsApp and one channel failure preserves Email',()=>setup(async({store,session})=>{
 const s=await store.subscribe(session,'domain');await provePhone(store,session);await store.preferences(session,s.subscription_id,both);
 let email=0,wa=0;
 const make=(channel,send)=>new SubscriptionDispatcher(store,{streamId:'failure',channel,send});
 const ed=make('email',async()=>{email++;return {accepted:true,id:'email-ok'};});
 const wd=make('whatsapp',async()=>{wa++;throw Error('secret token and private provider error');});
 for(const bad of [{availability:'unknown'},{availability:'ERROR'},{error:'parser failure'},{detectedAt:new Date(Date.now()-180001).toISOString()}])await assert.rejects(wd.send(event(bad)));
 const e=event();const results=await Promise.all([ed.send(e),wd.send(e)]);
 assert.equal(results[0].accepted,true);assert.equal(results[1].accepted,false);assert.equal(email,1);assert.equal(wa,1);
 await wd.send(e);assert.equal(wa,1);
 const records=await store.transact(db=>Object.values(db.deliveries));
 assert.deepEqual(records.map(r=>r.status).sort(),['FAILED','SENT']);
 assert.equal(JSON.stringify(records).includes('secret token'),false);
}));

test('WhatsApp dedup also prevents the same verified phone occupying two delivery positions',()=>setup(async({store,session})=>{
 const s=await store.subscribe(session,'domain');await provePhone(store,session);await store.preferences(session,s.subscription_id,both);
 const other=await store.verify((await store.challenge('second@example.invalid')).token);
 const b=await store.subscribe(other,'domain');
 // A number already attached to another verified owner is not assignable by another email.
 await assert.rejects(provePhone(store,other));
 await assert.rejects(store.preferences(other,b.subscription_id,both));
 assert.equal((await store.matching('domain','whatsapp')).length,1);
}));

test('Twilio templates isolate credentials and redact provider/network errors',async()=>{
 const {TwilioWhatsAppProvider}=await import('../scripts/whatsapp-provider.mjs');
 const calls=[],config={accountSid:'AC'+'1'.repeat(32),authToken:'secret-test-token',from:'whatsapp:'+phone,contentSid:'HX'+'2'.repeat(32),verificationContentSid:'HX'+'3'.repeat(32)};
 const provider=new TwilioWhatsAppProvider({...config,fetchImpl:async(url,options)=>{calls.push({url,options});return {ok:true,status:201,json:async()=>({sid:'SM'+'4'.repeat(32),status:'queued'})};}});
 const result=await provider.sendAvailability(event(),{whatsapp_number:phone});assert.equal(result.accepted,true);
 const body=new URLSearchParams(calls[0].options.body);
 assert.equal(body.get('To'),'whatsapp:'+phone);assert.equal(body.get('ContentSid'),config.contentSid);assert.equal(body.has('Body'),false);
 const variables=JSON.parse(body.get('ContentVariables'));assert.equal(variables['1'],'HOUSING UPDATE');assert.equal(variables['2'],'OurDomain South East');assert.equal(variables['5'],'Not yet verified');
 await provider.sendVerification({number:phone,code:'123456'});
 assert.equal(new URLSearchParams(calls[1].options.body).get('ContentSid'),config.verificationContentSid);
 const broken=new TwilioWhatsAppProvider({...config,fetchImpl:async()=>({ok:false,status:401,json:async()=>({code:20003,message:config.authToken})})});
 await assert.rejects(broken.sendAvailability(event(),{whatsapp_number:phone}),e=>e.message==='WhatsApp provider HTTP 401 (code 20003)'&&!e.message.includes(config.authToken));
 const network=new TwilioWhatsAppProvider({...config,fetchImpl:async()=>{throw Error(config.authToken);}});
 await assert.rejects(network.sendAvailability(event(),{whatsapp_number:phone}),e=>!e.message.includes(config.authToken));
 await assert.rejects(provider.sendAvailability(event({propertyUrl:'https://evil.invalid'}),{whatsapp_number:phone}));
});

const httpRequest=(server,path,body={},session='',origin='http://127.0.0.1:8765')=>new Promise(resolve=>{
 const req={url:path,method:'POST',headers:{host:'127.0.0.1:8767',origin,authorization:session?`Bearer ${session}`:undefined},async *[Symbol.asyncIterator](){yield JSON.stringify(body);}};
 let status;server.emit('request',req,{setHeader(){},writeHead(code){status=code;},end(body){resolve({status,body:JSON.parse(body)});}});
});
const twilio={accountSid:'AC'+'1'.repeat(32),authToken:'secret-relay-token',from:'whatsapp:'+phone,contentSid:'HX'+'2'.repeat(32),verificationContentSid:'HX'+'3'.repeat(32)};

test('relay reuses verified sessions, isolates WhatsApp outages, and sends a deduplicated TEST without housing history',()=>setup(async({dir,store,session})=>{
 const s=await store.subscribe(session,'domain');const calls=[];
 const server=createRelay({apiKey:'test-email-key',from:'sender@example.invalid',extensionId:'a'.repeat(32),streamId:'relay',ledgerDir:dir,
  whatsapp:{...twilio,fetchImpl:async(url,options)=>{calls.push(new URLSearchParams(options.body));return {ok:true,status:201,json:async()=>({sid:'SM'+'4'.repeat(32),status:'queued'})};}}});
 // The relay owns subscriptions.json, as it does in the existing Email implementation.
 const {copyFile}=await import('node:fs/promises');await copyFile(store.path,join(dir,'subscriptions.json'));
 try{
 const request=(path,body={},token=session,origin)=>httpRequest(server,path,body,token,origin);
 const status=await request('/subscriptions/targets');assert.equal(status.body.emailConfigured,true);assert.equal(status.body.whatsappConfigured,true);
 assert.equal((await request('/whatsapp/request-verification',{number:phone,consent:true},'')).status,400);
 const proof=await request('/whatsapp/request-verification',{number:phone,consent:true});assert.equal(proof.status,200);assert.deepEqual(proof.body,{ok:true});
 const code=JSON.parse(calls[0].get('ContentVariables'))['1'];assert.equal(proof.body.code,undefined);
 assert.equal((await request('/whatsapp/verify',{number:phone,code})).status,200);
 assert.equal((await request('/subscriptions/preferences',{subscription_id:s.subscription_id,...both})).status,200);
 const list=await request('/subscriptions/list');assert.equal(list.body.whatsapp.number,phone);
 assert.equal((await request('/whatsapp/test',{subscription_id:s.subscription_id})).status,200);
 const testVariables=JSON.parse(calls[1].get('ContentVariables'));assert.equal(testVariables['1'],'TEST / DEVELOPMENT');assert.match(testVariables['4'],/no real availability/);
 await request('/whatsapp/test',{subscription_id:s.subscription_id});assert.equal(calls.length,2);
 const db=JSON.parse(await readFile(join(dir,'subscriptions.json'),'utf8'));
 assert.equal(Object.values(db.deliveries).length,1);assert.equal(Object.values(db.deliveries)[0].history_event_id,null);
 assert.deepEqual(Object.keys(db.batches),[]);
 assert.equal((await request('/whatsapp',event())).status,403);
 assert.equal((await request('/whatsapp',event(),'',`chrome-extension://${'a'.repeat(32)}`)).body.accepted,true);assert.equal(calls.length,3);
 assert.equal(JSON.stringify(list.body).includes(twilio.authToken),false);
 }finally{server.close();}
}));

test('unconfigured WhatsApp never disables configured Email or exposes configuration secrets',()=>setup(async({dir})=>{
 const server=createRelay({apiKey:'private-email-key',from:'sender@example.invalid',extensionId:'a'.repeat(32),streamId:'relay',ledgerDir:dir});
 try{
 const result=await httpRequest(server,'/subscriptions/targets');assert.equal(result.body.emailConfigured,true);assert.equal(result.body.whatsappConfigured,false);
 assert.equal(JSON.stringify(result.body).includes('private-email-key'),false);
 assert.equal((await httpRequest(server,'/whatsapp/request-verification',{number:phone,consent:true})).status,503);
 }finally{server.close();}
}));

test('one real HistoryEvent drives both channels; identical/error/unknown/stale monitor observations send neither again',()=>setup(async({store,session})=>{
 const {providers}=await import('../outputs/Amsterdam-Housing-Watch/providers/index.js');
 const {HistoryRepository}=await import('../outputs/Amsterdam-Housing-Watch/history/repository.js');
 const {notifyHistory}=await import('../outputs/Amsterdam-Housing-Watch/notifications/history.js');
 const {NotificationService,EmailChannel,WhatsAppChannel}=await import('../outputs/Amsterdam-Housing-Watch/notifications/service.js');
 const s=await store.subscribe(session,'domain');await provePhone(store,session);await store.preferences(session,s.subscription_id,both);
 const data={},repo=new HistoryRepository({get:async k=>({[k]:structuredClone(data[k])}),set:async v=>Object.assign(data,structuredClone(v))});
 const sent=[];let clock=Date.now()-10000;
 const channel=name=>new SubscriptionDispatcher(store,{streamId:'integration',channel:name,send:async(e,row)=>{sent.push([name,e.id,row.subscription_id]);return {accepted:true,id:name};}});
 const service=new NotificationService([new EmailChannel({enabled:true,transport:channel('email')}),new WhatsAppChannel({enabled:true,transport:channel('whatsapp')})]);
 const observe=async(status,error=null)=>{const at=new Date(clock+=1000).toISOString();return repo.record({provider:'domain',observed_at:at,error,listings:error?[]:[providers.domain.normalize({sourceId:'1101569',name:'Standard Studio',status,evidence:status},at)]});};
 await observe('unavailable');const changed=await observe('available');assert.equal(changed.events.length,1);
 await notifyHistory(changed,'domain',service);assert.equal(sent.length,2);assert.equal(sent[0][1],changed.events[0].event_id);assert.equal(sent[1][1],changed.events[0].event_id);
 const repeated=await observe('available');assert.equal(repeated.events.length,0);await notifyHistory(repeated,'domain',service);
 await notifyHistory(await observe('unknown'),'domain',service);await notifyHistory(await observe('available','parser failure'),'domain',service);
 await notifyHistory(changed,'domain',service,{},Date.parse(changed.events[0].observed_at)+180001);
 await notifyHistory(changed,'domain',service);assert.equal(sent.length,2);
}));

test('extension WhatsApp transport forwards the same event to its own relay channel without credentials',async()=>{
 const {LocalWhatsAppTransport}=await import('../outputs/Amsterdam-Housing-Watch/notifications/history.js');
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({accepted:true,id:'relay'})};};
 try{const e=event();await new LocalWhatsAppTransport().send(e);assert.equal(calls[0].url,'http://127.0.0.1:8767/whatsapp');assert.deepEqual(JSON.parse(calls[0].options.body),e);assert.deepEqual(Object.keys(calls[0].options.headers),['Content-Type']);}
 finally{globalThis.fetch=original;}
});

test('real relay dispatchers keep Resend accepted when the Twilio HTTP request fails',()=>setup(async({dir,store,session})=>{
 const s=await store.subscribe(session,'domain');await provePhone(store,session);await store.preferences(session,s.subscription_id,both);
 const {copyFile}=await import('node:fs/promises');await copyFile(store.path,join(dir,'subscriptions.json'));
 let email=0,whatsapp=0;
 const server=createRelay({apiKey:'test-email-key',from:'sender@example.invalid',extensionId:'a'.repeat(32),streamId:'failure-isolation',ledgerDir:dir,
  fetchImpl:async()=>{email++;return {ok:true,status:200,json:async()=>({id:'email-accepted'})};},
  whatsapp:{...twilio,fetchImpl:async()=>{whatsapp++;return {ok:false,status:500,json:async()=>({code:20500,message:twilio.authToken})};}}});
 try{
 const e=event(),origin=`chrome-extension://${'a'.repeat(32)}`;
 const [er,wr]=await Promise.all([httpRequest(server,'/email',e,'',origin),httpRequest(server,'/whatsapp',e,'',origin)]);
 assert.equal(er.body.accepted,true);assert.equal(wr.body.accepted,false);assert.equal(email,1);assert.equal(whatsapp,1);
 await httpRequest(server,'/whatsapp',e,'',origin);assert.equal(whatsapp,1);
 const db=JSON.parse(await readFile(join(dir,'subscriptions.json'),'utf8'));
 const record=Object.values(db.deliveries).find(d=>d.channel==='whatsapp');assert.equal(record.failure_reason,'WhatsApp provider HTTP 500 (code 20500)');
 assert.equal(JSON.stringify(db).includes(twilio.authToken),false);
 }finally{server.close();}
}));

test('WhatsApp unsubscribe/resubscribe joins the end and changing channel settings preserves FIFO',()=>setup(async({store,session})=>{
 const a=await store.subscribe(session,'domain');await provePhone(store,session);await store.preferences(session,a.subscription_id,both);
 const other=await store.verify((await store.challenge('later@example.invalid')).token),b=await store.subscribe(other,'domain');
 const otherPhone='+8613812345678';await provePhone(store,other,otherPhone);await store.preferences(other,b.subscription_id,{...both,whatsapp_number:otherPhone});
 await store.preferences(session,a.subscription_id,{...both,email_enabled:false});
 assert.deepEqual((await store.matching('domain','whatsapp')).map(s=>s.subscription_id),[a.subscription_id,b.subscription_id]);
 await store.unsubscribe(session,a.subscription_id);const a2=await store.subscribe(session,'domain');await store.preferences(session,a2.subscription_id,both);
 assert.deepEqual((await store.matching('domain','whatsapp')).map(s=>s.subscription_id),[b.subscription_id,a2.subscription_id]);
}));

test('creating a WhatsApp-only target applies verified preferences atomically without an interim Email subscription',()=>setup(async({store,session})=>{
 await assert.rejects(store.subscribe(session,'domain',{...both,email_enabled:false}));
 assert.equal((await store.list(session)).length,0);
 await provePhone(store,session);
 const s=await store.subscribe(session,'domain',{...both,email_enabled:false});
 assert.equal(s.email_enabled,false);assert.equal(s.whatsapp_enabled,true);
 assert.equal((await store.matching('domain')).length,0);assert.equal((await store.matching('domain','whatsapp')).length,1);
}));

test('unconfigured WhatsApp relay is reported as not-configured rather than accepted or a sending failure',async()=>{
 const {LocalWhatsAppTransport}=await import('../outputs/Amsterdam-Housing-Watch/notifications/history.js');
 const {WhatsAppChannel}=await import('../outputs/Amsterdam-Housing-Watch/notifications/service.js');
 const original=globalThis.fetch;
 globalThis.fetch=async()=>({ok:false,status:503,json:async()=>({error:'WhatsApp delivery is not configured'})});
 try{const channel=new WhatsAppChannel({enabled:true,transport:new LocalWhatsAppTransport()});assert.deepEqual(await channel.send(event()),{channel:'whatsapp',status:'not-configured'});}
 finally{globalThis.fetch=original;}
});
