import http from 'node:http';
import {mkdir,open,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {SubscriptionStore,SubscriptionDispatcher,subscriptionTargets,deliverOnce} from './email-subscriptions.mjs';
import {TwilioWhatsAppProvider} from './whatsapp-provider.mjs';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {formatAvailability} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';

// Environment-only credentials; recipient cannot be supplied by a browser request.
export function createEmailTransport({apiKey,from,to,streamId,ledgerDir,fetchImpl=fetch}) {
 if(!apiKey||!from||!to||!streamId||!ledgerDir)throw Error('Missing Email environment configuration');
 return {async send(event){
  if(event.type!=='AVAILABILITY_DETECTED'||event.availability!=='available'||typeof event.id!=='string'||!event.id||!Number.isFinite(Date.parse(event.detectedAt))||Date.now()-Date.parse(event.detectedAt)>180000||Date.parse(event.detectedAt)>Date.now())throw Error('Invalid or stale availability event');
  const key=createHash('sha256').update(`${streamId}:${event.id}`).digest('hex');
  await mkdir(ledgerDir,{recursive:true,mode:0o700});
  const path=resolve(ledgerDir,`${key}.json`);
  try{const handle=await open(path,'wx',0o600);await handle.writeFile(JSON.stringify({status:'pending'}));await handle.close();}
  catch(error){if(error.code!=='EEXIST')throw error;const receipt=JSON.parse(await readFile(path,'utf8'));if(receipt.accepted)return receipt;throw Error('Delivery outcome uncertain; inspect provider dashboard before retrying');}
  // Pending reservations survive failures/restarts. Never automatically resend an uncertain outcome.
  const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({from,to:[to],subject:`Housing availability: ${event.property || event.provider}`,text:formatAvailability(event)}),signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error(`Email provider HTTP ${response.status}`);
  const body=await response.json();if(!body.id)throw Error('Missing Email receipt');
  const receipt={accepted:true,id:body.id};await writeFile(path,JSON.stringify(receipt),{mode:0o600});return receipt;
 }};
}
export function createRelay(config){
 if(!config.ledgerDir)throw Error('Missing local ledger directory');
 const emailConfigured=!!(config.apiKey&&config.from&&config.streamId&&/^[a-p]{32}$/.test(config.extensionId||''));
 const whatsappProvider=new TwilioWhatsAppProvider(config.whatsapp);
 const whatsappConfigured=!!(whatsappProvider.configured&&config.streamId&&/^[a-p]{32}$/.test(config.extensionId||''));
 const origin=`chrome-extension://${config.extensionId}`,local='http://127.0.0.1:8767',website='http://127.0.0.1:8765';
 const store=new SubscriptionStore(resolve(config.ledgerDir,'subscriptions.json'));
 const dispatcher=emailConfigured?new SubscriptionDispatcher(store,{streamId:config.streamId,send:(event,s)=>
  createEmailTransport({...config,to:s.email,streamId:`${config.streamId}:subscription:${s.subscription_id}`}).send(event)}):null;
 const transport=emailConfigured&&config.testFallback===true ? createEmailTransport(config) : dispatcher;
 const whatsappDispatcher=whatsappConfigured?new SubscriptionDispatcher(store,{streamId:config.streamId,channel:'whatsapp',send:(event,s)=>whatsappProvider.sendAvailability(event,s)}):null;
 return http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  if(req.headers.host!=='127.0.0.1:8767')return reply(403,{error:'Forbidden host'});
  if(req.method==='GET'&&['/','/subscriptions','/subscriptions.js'].includes(req.url)){
   const script=req.url==='/subscriptions.js';
   try{const body=await readFile(new URL(script?'./email-subscriptions-ui.js':'./email-subscriptions-ui.html',import.meta.url));res.writeHead(200,{'Content-Type':script?'text/javascript; charset=utf-8':'text/html; charset=utf-8'});return res.end(body);}
   catch{return reply(500,{error:'Subscription UI unavailable'});}
  }
  if(!(['/email','/whatsapp'].includes(req.url)?[origin]:[local,website,...(emailConfigured||whatsappConfigured?[origin]:[])]).includes(req.headers.origin))return reply(403,{error:'Forbidden origin'});
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','POST');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');return reply(204,{});}
  if(req.method!=='POST')return reply(404,{});
  try{
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>16384)return reply(413,{});}
   const body=JSON.parse(raw),session=req.headers.authorization?.replace(/^Bearer /,'');
   if(req.url==='/subscriptions/targets')return reply(200,{targets:subscriptionTargets,emailConfigured,whatsappConfigured});
   if(req.url==='/email')return emailConfigured?reply(200,await transport.send(body)):reply(503,{error:'Email delivery is not configured'});
   if(req.url==='/whatsapp')return whatsappConfigured?reply(200,await whatsappDispatcher.send(body)):reply(503,{error:'WhatsApp delivery is not configured'});
   if(req.url==='/request-verification'){
    if(!emailConfigured)return reply(503,{error:'Email delivery is not configured'});
    const challenge=await store.challenge(body.email,body.monitor_ids);
    console.info('email-verification: Resend request started');
    const response=await (config.fetchImpl||fetch)('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${config.apiKey}`,'Content-Type':'application/json'},body:JSON.stringify({from:config.from,to:[challenge.email],subject:'Verify your housing alert email',text:`Verify your email to manage housing subscriptions. This link expires in 15 minutes. Open on the computer running the local relay:\n${website}/dashboard.html#verify=${challenge.token}\nIf you did not request this, ignore it.`}),signal:AbortSignal.timeout(12000)});
    const receipt=await response.json().catch(()=>({}));
    const safeCode=['validation_error','restricted_api_key','invalid_api_key','missing_api_key','rate_limit_exceeded','application_error'].includes(receipt.name)?receipt.name:'unspecified';
    console.info(JSON.stringify({operation:'email-verification',resendStatus:response.status,accepted:response.ok&&!!receipt.id,error:response.ok?null:safeCode}));
    if(!response.ok||!receipt.id)return reply(502,{error:'Verification delivery not acknowledged',resendStatus:response.status,code:safeCode});
    return reply(200,{ok:true});
   }
   if(req.url==='/verify')return reply(200,{session:await store.verify(body.token)});
   if(req.url==='/subscriptions/list')return reply(200,{targets:subscriptionTargets,subscriptions:await store.list(session),whatsapp:await store.whatsappIdentity(session)});
   if(req.url==='/subscriptions/create'){
    if(body.preferences?.whatsapp_enabled&&!whatsappConfigured)return reply(503,{error:'WhatsApp delivery is not configured'});
    return reply(200,await store.subscribe(session,body.monitor_id,body.preferences));
   }
   if(req.url==='/subscriptions/update')return reply(200,await store.update(session,body.subscription_id,body.enabled));
   if(req.url==='/subscriptions/unsubscribe')return reply(200,await store.unsubscribe(session,body.subscription_id));
   if(req.url==='/subscriptions/preferences'){
    if(body.whatsapp_enabled&&!whatsappConfigured)return reply(503,{error:'WhatsApp delivery is not configured'});
    return reply(200,await store.preferences(session,body.subscription_id,body));
   }
   if(req.url==='/whatsapp/request-verification'){
    if(!whatsappConfigured)return reply(503,{error:'WhatsApp delivery is not configured'});
    const challenge=await store.challengeWhatsApp(session,body.number,body.consent);
    await whatsappProvider.sendVerification(challenge);
    return reply(200,{ok:true});
   }
   if(req.url==='/whatsapp/verify')return reply(200,await store.verifyWhatsApp(session,body.number,body.code));
   if(req.url==='/whatsapp/test'){
    if(!whatsappConfigured)return reply(503,{error:'WhatsApp delivery is not configured'});
    const s=(await store.list(session)).find(s=>s.subscription_id===body.subscription_id);
    if(!s||!(await store.matching(s.monitor_id,'whatsapp')).some(row=>row.subscription_id===s.subscription_id))throw Error('Active verified WhatsApp subscription required');
    const target=TARGETS[s.monitor_id],at=new Date().toISOString();
    // Separate development payload, never inserted into monitor/history storage. One test per subscription/day.
    const event={id:`TEST:${s.subscription_id}:${at.slice(0,10)}`,monitor_id:s.monitor_id,property:target.name,propertyUrl:target.applicationUrl,applicationUrl:target.applicationUrl,detectedAt:at};
    return reply(200,await deliverOnce(store,{streamId:config.streamId,event,subscription:s,channel:'whatsapp',test:true,send:(e,row)=>whatsappProvider.sendTest(e,row)}));
   }
   return reply(404,{});
  }catch(error){
   if(req.url.startsWith('/whatsapp')&&/^WhatsApp provider HTTP \d{3}( \(code \d+\))?$/.test(error?.message||''))return reply(502,{error:error.message});
   if(req.url==='/request-verification')console.error(JSON.stringify({operation:'email-verification',error:error?.name||'Error',cause:/^[A-Z_0-9]+$/.test(error?.cause?.code||'')?error.cause.code:null,stage:error?.message==='fetch failed'?'network':'request'}));
   return reply(400,{error:'Request failed. Check verification/session expiry, configuration, or wait before requesting another link.'});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const e=process.env;
 const server=createRelay({apiKey:e.RESEND_API_KEY,from:e.EMAIL_FROM,to:e.EMAIL_TO,streamId:e.HOUSING_STREAM_ID,extensionId:e.EMAIL_EXTENSION_ID,ledgerDir:resolve('work/email-delivery'),testFallback:e.EMAIL_TEST_FALLBACK==='true',
  whatsapp:{accountSid:e.TWILIO_ACCOUNT_SID,authToken:e.TWILIO_AUTH_TOKEN,from:e.TWILIO_WHATSAPP_FROM,contentSid:e.TWILIO_WHATSAPP_CONTENT_SID,verificationContentSid:e.TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID}});
 server.listen(8767,'127.0.0.1',()=>console.log('Email relay: http://127.0.0.1:8767 /subscriptions (acceptance is not inbox delivery)'));
}
