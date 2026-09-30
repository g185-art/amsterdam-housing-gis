import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const children=[];
function stop(){for(const child of children)child.kill('SIGTERM');}
process.on('SIGINT',()=>{stop();process.exit(0);});process.on('SIGTERM',()=>{stop();process.exit(0);});
const services=[
 {port:8765,script:'scripts/serve-gis.mjs',path:'/dashboard.html',check:async r=>r.ok&&(await r.text()).includes('id="alerts"')},
 {port:8767,script:'scripts/email-relay.mjs',path:'/subscriptions/targets',options:{method:'POST',headers:{Origin:'http://127.0.0.1:8765','Content-Type':'application/json'},body:'{}'},check:async r=>r.ok&&Array.isArray((await r.json()).targets)}
];
async function probe(s){try{const r=await fetch(`http://127.0.0.1:${s.port}${s.path}`,{...s.options,signal:AbortSignal.timeout(1500)});if(!await s.check(r))throw Error(`Unexpected service on port ${s.port}`);return true;}catch(e){if(e.cause?.code==='ECONNREFUSED')return false;throw e;}}
try{
 for(const service of services){
  if(await probe(service)){console.log(`Reusing service on ${service.port}`);continue;}
  const child=spawn(process.execPath,['--env-file-if-exists=.env',service.script],{stdio:'inherit'});children.push(child);
  child.on('error',e=>{console.error(e.message);stop();process.exit(1);});
  child.on('exit',code=>{console.error(`${service.port} service exited (${code})`);stop();process.exit(code||1);});
  let ready=false;
  for(let n=0;n<30;n++){if(await probe(service)){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,100));}
  if(!ready)throw Error(`Service ${service.port} did not become ready`);
 }
 console.log('Open in Chrome: http://127.0.0.1:8765/dashboard.html#alerts');
 console.log('Keep running. Ctrl+C stops only services started by this command. Missing Email credentials never enable sending.');
 if(!children.length)console.log('Both existing services were already running.');
}catch(e){console.error(e.message);stop();process.exit(1);}
