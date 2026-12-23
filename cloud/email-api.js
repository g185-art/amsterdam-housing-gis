import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {subscriptionTargets} from '../scripts/email-subscriptions.mjs';
const routes=new Set(['/subscriptions/targets','/request-verification','/verify','/subscriptions/list','/subscriptions/create','/subscriptions/update','/subscriptions/unsubscribe','/subscriptions/status']);
export function httpsOrigin(value){
 try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.origin!==value)throw Error();return url;}
 catch{throw Error('An exact HTTPS origin is required');}
}
const publicSubscription=s=>Object.fromEntries(['subscription_id','monitor_id','rooms','subscribed_at','enabled','created_at','updated_at'].map(k=>[k,s[k]]));
export function createSubscriptionAPI({publicOrigin,allowedOrigins=[publicOrigin],simulation=false,store,tls,verificationEnabled=false,reserveVerification,sendVerification,rateLimit}){
 const publicURL=httpsOrigin(publicOrigin);if(!Array.isArray(allowedOrigins)||!allowedOrigins.length)throw Error('Explicit allowed origins required');
 const origins=new Set(allowedOrigins.map(value=>httpsOrigin(value).origin));
 if(typeof rateLimit!=='function')throw Error('Persistent API rate limiter required');
 if(verificationEnabled&&(typeof reserveVerification!=='function'||typeof sendVerification!=='function'))throw Error('Budgeted verification transport required');
 const server=https.createServer(tls||{},async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Vary','Origin');
  const reply=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(body===undefined?'':JSON.stringify(body));};
  // Forwarded headers never establish HTTPS, host authority or caller identity.
  if(req.socket?.encrypted!==true||req.headers.host!==publicURL.host)return reply(403,{error:'Forbidden request'});
  if(req.method==='GET'&&req.url==='/subscriptions.css'){
   if(req.headers.origin&&!origins.has(req.headers.origin))return reply(403,{error:'Forbidden origin'});
   try{
    const style=await readFile(new URL('../scripts/email-subscriptions-ui.css',import.meta.url));
    res.writeHead(200,{'Content-Type':'text/css; charset=utf-8'});return res.end(style);
   }catch{return reply(503,{error:'Styles unavailable'});}
  }
  if(req.method==='GET'&&['/subscriptions','/subscriptions.js'].includes(req.url)){
   if(req.headers.origin&&!origins.has(req.headers.origin))return reply(403,{error:'Forbidden request'});
   const script=req.url==='/subscriptions.js';
   try{let content=await readFile(new URL(script?'../scripts/email-subscriptions-ui.js':'../scripts/email-subscriptions-ui.html',import.meta.url),'utf8');

    if(simulation&&!script)content=content.replace('<main>','<main><strong>Private Alpha · 模拟邮件 · @example.invalid · verification.txt</strong>');
    res.writeHead(200,{'Content-Type':script?'text/javascript; charset=utf-8':'text/html; charset=utf-8'});return res.end(content);
   }catch{return reply(503,{error:'Subscription portal unavailable'});}
  }
  if(!origins.has(req.headers.origin))return reply(403,{error:'Forbidden request'});
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
  if(!routes.has(req.url))return reply(404,{error:'Unknown route'});
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','POST');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');return reply(204);}
  if(req.method!=='POST')return reply(405,{error:'POST required'});
  if(req.headers['content-type']!=='application/json')return reply(415,{error:'JSON required'});
  try{
   if(!await rateLimit(req.socket.remoteAddress||'unknown'))return reply(429,{error:'Request limit reached'});
   let raw='',size=0;for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>16384)return reply(413,{error:'Request too large'});raw+=chunk;}
   let body;try{body=JSON.parse(raw);}catch{return reply(400,{error:'Invalid JSON'});}
   if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{error:'Invalid request'});
   if(req.url==='/subscriptions/targets')return reply(200,{targets:store.catalog?await store.catalog():subscriptionTargets,verificationEnabled,simulation});
   if(req.url==='/request-verification'){
    if(!verificationEnabled)return reply(503,{error:'Verification sending is disabled'});
    if(simulation&&!/^[^@]+@example\.invalid$/i.test(body.email))return reply(400,{error:'Simulation addresses only'});
    const challenge=await store.challenge(body.email,body.monitor_ids);
    if(!await reserveVerification())return reply(429,{error:'Message budget exhausted'});
    const selected=subscriptionTargets.find(t=>t.building_id&&t.building_id===body.building_id);
    const choice=selected?'&building='+encodeURIComponent(selected.building_id):'';
    const result=await sendVerification({email:challenge.email,url:`${publicOrigin}/subscriptions#verify=${challenge.token}${choice}`});
    if(result?.accepted!==true)return reply(502,{error:'Verification not acknowledged'});
    return reply(200,{ok:true});
   }
   if(req.url==='/verify')return reply(200,{session:await store.verify(body.token)});
   const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'');if(!match)return reply(401,{error:'Email proof required'});
   const session=match[1];
   if(req.url==='/subscriptions/list')return reply(200,{targets:subscriptionTargets,subscriptions:(await store.list(session)).map(publicSubscription)});
   if(req.url==='/subscriptions/create')return reply(200,publicSubscription(await store.subscribe(session,body.monitor_id,body.rooms)));
   if(req.url==='/subscriptions/update')return reply(200,publicSubscription(await store.update(session,body.subscription_id,body.enabled,body.rooms)));
   if(req.url==='/subscriptions/unsubscribe')return reply(200,await store.unsubscribe(session,body.subscription_id));
   if(req.url==='/subscriptions/status')return reply(200,{deliveries:await store.deliverySummary(session)});
  }catch(error){return reply(/rate limit|Wait one minute/.test(error?.message||'')?429:401,{error:'Proof invalid, expired or request unavailable'});}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=5000;server.maxRequestsPerSocket=100;
 return server;
}

export async function startSubscriptionAPI(env=process.env,{poolFactory,readTLS,serverFactory=createSubscriptionAPI}={}){
 if(env.EMAIL_API_ENABLED!=='true')return {status:'disabled'};
 const {poolFor,migrate}=await import('./database.js');const {assertRuntimeProvenance,runtimeExpectation}=await import('./runtime-provenance.js');
 const {PostgresSubscriptionStore,startEmailMaintenance,apiRateLimiter}=await import('./email-store.js');const {deliveryLimits}=await import('./email-worker.js');const {reserveEmailBudget}=await import('./email-outbox.js');
 const expected=runtimeExpectation(env),publicURL=httpsOrigin(env.EMAIL_PUBLIC_ORIGIN);
 if(!env.EMAIL_ALLOWED_ORIGINS)throw Error('Explicit allowed HTTPS origins required');
 const allowedOrigins=env.EMAIL_ALLOWED_ORIGINS.split(',');allowedOrigins.forEach(httpsOrigin);
 if(!allowedOrigins.includes(publicURL.origin))throw Error('Public origin must be allowed');
 if(!env.EMAIL_TLS_CERT_FILE||!env.EMAIL_TLS_KEY_FILE)throw Error('Direct TLS certificate/key paths required');
 if(!env.EMAIL_API_RATE_SECRET||env.EMAIL_API_RATE_SECRET.length<32)throw Error('Persistent API rate key required');
 const verificationEnabled=env.EMAIL_VERIFICATION_ENABLED==='true';
 if(verificationEnabled&&expected.mode!=='production')throw Error('Private pilot cannot send real verification mail');
 const limits=verificationEnabled?deliveryLimits(env):null;
 if(verificationEnabled&&(!env.RESEND_API_KEY||!env.EMAIL_FROM))throw Error('Verification provider configuration required');
 const port=Number(env.EMAIL_API_PORT||8443);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid HTTPS API port');
 const pool=(poolFactory||poolFor)(env.DATABASE_URL);let stopMaintenance,server;
 try{await migrate(pool);await assertRuntimeProvenance(pool,expected);
  const fs=await import('node:fs/promises');const load=readTLS||fs.readFile;
  const tls={cert:await load(env.EMAIL_TLS_CERT_FILE),key:await load(env.EMAIL_TLS_KEY_FILE)};
  const store=new PostgresSubscriptionStore(pool);stopMaintenance=await startEmailMaintenance(store);
  server=serverFactory({publicOrigin:publicURL.origin,allowedOrigins,store,tls,rateLimit:apiRateLimiter(pool,env.EMAIL_API_RATE_SECRET),verificationEnabled,
   reserveVerification:()=>reserveEmailBudget(pool,limits),sendVerification:async({email,url})=>{
    // Identity is rechecked at every actual external operation, not a caller's JSON flags.
    await assertRuntimeProvenance(pool,expected);
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.EMAIL_FROM,to:[email],subject:'Verify your housing alert email',text:`Verify your email. This single-use link expires in 15 minutes:\n${url}\nIgnore this message if you did not request it.`}),signal:AbortSignal.timeout(12000)});
    const receipt=await response.json().catch(()=>({}));return {accepted:response.ok&&typeof receipt.id==='string'&&!!receipt.id};
   }});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,env.EMAIL_API_BIND_HOST||'127.0.0.1',resolve);});
  return {status:'started',close:async()=>{await new Promise(resolve=>server.close(resolve));await stopMaintenance?.();await pool.end();}};
 }catch(error){if(server?.listening)await new Promise(resolve=>server.close(resolve));await stopMaintenance?.();await pool.end();throw error;}
}
const {pathToFileURL}=await import('node:url');const {resolve}=await import('node:path');
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const service=await startSubscriptionAPI();if(service.close)for(const name of ['SIGTERM','SIGINT'])process.once(name,()=>service.close().catch(()=>{process.exitCode=1;}));}
 catch(error){console.error(JSON.stringify({operation:'email-https-api',status:'failed',code:error?.code||error?.name||'Error'}));process.exitCode=1;}
}
