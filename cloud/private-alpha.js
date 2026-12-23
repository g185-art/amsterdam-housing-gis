import {reservePreview} from './solo-budget.js';
// One local process owns the private state. No external transport or public bind.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {openSoloStore} from './solo-store.js';
import {preview} from './mail-preview.js';
import {createSubscriptionAPI} from './email-api.js';
import {dispatchAlert,ingest} from './extension-alerts.js';

function minuteLimit(max){
 let start=0,count=0;
 return async()=>{
  if(Date.now()-start>=60000){start=Date.now();count=0;}
  return ++count<=max;
 };
}
export async function startPrivateAlpha(dir){
 if(!isAbsolute(dir))throw Error('Use an absolute private Alpha directory');
 await mkdir(dir,{mode:0o700,recursive:true});
 const store=openSoloStore(dir);
 const out=join(dir,'simulated-outbox');
 await mkdir(out,{recursive:true,mode:0o700});
 const origin='https://localhost:8843';
 const tls={cert:await readFile(join(dir,'localhost.crt')),key:await readFile(join(dir,'localhost.key'))};
 const portal=createSubscriptionAPI({
  publicOrigin:origin,store,tls,verificationEnabled:true,simulation:true,
  rateLimit:minuteLimit(100),reserveVerification:()=>store.transact(db=>reservePreview(db,store.now(),'verification')),
  sendVerification:async({url,email})=>{
   if(!email.endsWith('@example.invalid'))return {accepted:false};
   await writeFile(join(dir,'verification.txt'),url,{mode:0o600});
   return {accepted:true};
  }
 });
 await new Promise((resolve,reject)=>{
  portal.once('error',reject);portal.listen(8843,'127.0.0.1',resolve);
 });
 let busy=false;
 const timer=setInterval(async()=>{
  if(busy)return;
  busy=true;
  try{
   const status=await dispatchAlert(store,(event,recipient,key)=>preview(out,event,key),reservePreview);
   if(status!=='idle')console.info('Private Alpha:',status);
  }catch{console.error('Private Alpha queue unavailable');}
  finally{busy=false;}
 },1000).unref();
 console.info('Private Alpha simulation only: https://localhost:8843/subscriptions');
 return {ingest:input=>ingest(store,input),close(){clearInterval(timer);portal.close(()=>store.close?.());}};
}
