// Disposable loopback TLS acceptance; no provider/source network requests or production secrets.
import https from 'node:https';import {execFileSync} from 'node:child_process';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';
import {createSubscriptionAPI} from '../cloud/email-api.js';import {SubscriptionStore} from '../scripts/email-subscriptions.mjs';
const directory=await mkdtemp(join(tmpdir(),'email-https-'));let server;
try{
 const key=join(directory,'fixture-key.pem'),cert=join(directory,'fixture-cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=alerts.example.invalid','-keyout',key,'-out',cert],{stdio:'ignore',timeout:10000});
 server=createSubscriptionAPI({publicOrigin:'https://alerts.example.invalid',allowedOrigins:['https://alerts.example.invalid'],store:new SubscriptionStore(join(directory,'s.json')),tls:{key:await readFile(key),cert:await readFile(cert)},rateLimit:async()=>true});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const call=(origin,host='alerts.example.invalid')=>new Promise((resolve,reject)=>{
  const req=https.request({hostname:'127.0.0.1',port:server.address().port,path:'/subscriptions/targets',method:'POST',servername:'alerts.example.invalid',rejectUnauthorized:false,headers:{Host:host,Origin:origin,'Content-Type':'application/json'}},res=>{let text='';res.on('data',chunk=>text+=chunk);res.once('end',()=>resolve({status:res.statusCode,encrypted:res.socket?.encrypted??true,body:JSON.parse(text),cache:res.headers['cache-control']}));});req.setTimeout(3000,()=>req.destroy(Error('fixture timeout')));req.once('error',reject);req.end('{}');
 });
 const allowed=await call('https://alerts.example.invalid');assert.equal(allowed.status,200);assert.equal(allowed.cache,'no-store');assert.equal(allowed.body.targets.length,5);assert.equal(JSON.stringify(allowed.body).includes('email'),false);
 assert.equal((await call('https://evil.invalid')).status,403);assert.equal((await call('https://alerts.example.invalid','evil.invalid')).status,403);
 console.log(JSON.stringify({passed:3,failed:0,real_mail_calls:0,tls_loopback:true}));
}finally{if(server?.listening)await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});}
