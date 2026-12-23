import https from 'node:https';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function prepareAlpha(dir){
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',join(dir,'localhost.key'),'-out',join(dir,'localhost.crt')],{stdio:'ignore',timeout:10000});
}
export async function checkAlpha(dir,snapshot){
 const ca=await fs.readFile(join(dir,'localhost.crt'));
 const api=(path,body,session)=>new Promise((resolve,reject)=>{
  const req=https.request({hostname:'127.0.0.1',port:8843,servername:'localhost',ca,path,method:'POST',
   headers:{Host:'localhost:8843',Origin:'https://localhost:8843','Content-Type':'application/json',...(session?{Authorization:'Bearer '+session}:{})}},res=>{
    let raw='';res.on('data',part=>raw+=part);res.on('end',()=>{
     if(res.statusCode!==200)return reject(Error(path+' HTTP '+res.statusCode));
     resolve(JSON.parse(raw));
    });
   });
  req.on('error',reject);req.end(JSON.stringify(body));
 });
 const listing=snapshot.listings.find(l=>l.current_available);
 assert.ok(listing);
 const targets=(await api('/subscriptions/targets',{})).targets;
 assert.equal(targets.filter(t=>t.unavailable).length,2);
 assert.ok(targets.some(t=>t.rooms.some(r=>r.room_type_id===listing.room_type_id)));
 await api('/request-verification',{email:'alpha@example.invalid'});
 const link=await fs.readFile(join(dir,'verification.txt'),'utf8');
 const {session}=await api('/verify',{token:new URLSearchParams(new URL(link).hash.slice(1)).get('verify')});
 const sub=await api('/subscriptions/create',{monitor_id:listing.monitor_id,rooms:[listing.room_type_id]},session);
 const out=join(dir,'simulated-outbox');
 await fs.access(join(dir,'alpha.sqlite'));
 for(let i=0;i<30;i++){
  const files=(await fs.readdir(out)).filter(f=>/^[a-f0-9]{64}\.json$/.test(f));
  if(files.length){
   assert.equal(files.length,1);
   const mail=JSON.parse(await fs.readFile(join(out,files[0])));
   const draft=await fs.readFile(join(out,files[0].replace('.json','.eml')),'utf8');
   assert.match(draft,/Subject: .*Current availability/);
   assert.doesNotMatch(draft,/^To:/mi);
   assert.ok(mail.simulation);assert.equal(mail.event.type,'CURRENT_AVAILABILITY');
   assert.equal(mail.event.detectedAt,listing.observed_at);
   await api('/subscriptions/unsubscribe',{subscription_id:sub.subscription_id},session);
   assert.equal((await api('/subscriptions/list',{},session)).subscriptions.length,0);
   console.log('PASS isolated Chromium → V0 → HTTPS verification → matching room → simulated summary → unsubscribe');
   return;
  }
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 throw Error('Missing simulated message');
}
