import {writeFile,rename,readdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {formatAvailability} from '../outputs/Amsterdam-Housing-Watch/notifications/service.js';

// Preview files are intentionally unaddressed. Never write verification links or recipient data here.
export async function preview(dir,event,key){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid message key');
 const subject=event.type==='CURRENT_AVAILABILITY'?'Current availability':'New availability';
 const body='SIMULATION ONLY — no email sent.\n\n'+formatAvailability(event);
 const lines=Buffer.from(body).toString('base64').match(/.{1,76}/g);
 const eml=['From: AHI <preview@example.invalid>','Subject: [AHI simulation] '+subject,
  'Date: '+new Date(event.detectedAt).toUTCString(),'Message-ID: <'+key+'@example.invalid>',
  'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',...lines,''].join('\r\n');
 for(const [ext,value] of [['eml',eml],['json',JSON.stringify({simulation:true,event})]]){
  const file=join(dir,key+'.'+ext);
  await writeFile(file+'.tmp',value,{mode:0o600});
  await rename(file+'.tmp',file);
 }
 const files=(await readdir(dir)).filter(f=>/^[a-f0-9]{64}\.json$/.test(f));
 if(files.length>100){
  const {stat}=await import('node:fs/promises');
  const ordered=await Promise.all(files.map(async f=>({f,at:(await stat(join(dir,f))).mtimeMs})));
  for(const {f} of ordered.sort((a,b)=>b.at-a.at).slice(100)){
   await unlink(join(dir,f.replace(/json$/,'eml'))).catch(e=>{if(e.code!=='ENOENT')throw e;});
   await unlink(join(dir,f));
  }
 }
 return {status:'simulated'};
}
