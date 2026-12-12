import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {ENTITIES} from '../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js';
import {validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
const names={buildings:'Building',monitorStatus:'MonitorStatus',roomTypes:'RoomType',listings:'Listing'};
export function sanitizeSnapshot(input){
 validateSnapshot(input);
 const out={contractVersion:'0',history:[]};
 for(const [key,entity] of Object.entries(names)) out[key]=input[key].map(row=>Object.fromEntries(Object.keys(ENTITIES[entity]).map(k=>[k,row[k]])));
 return validateSnapshot(out);
}
export async function writeSnapshot(file,input,{now=()=>new Date(),rename=fs.rename}={}){
 const snapshot=sanitizeSnapshot(input),data=JSON.stringify({exportedAt:now().toISOString(),snapshot});
 if(Buffer.byteLength(data)>2_000_000) throw Error('Snapshot too large');
 const dir=path.dirname(file);await fs.mkdir(dir,{recursive:true,mode:0o700});
 const temporary=path.join(dir,'.snapshot-'+randomUUID()+'.tmp');
 try{await fs.writeFile(temporary,data,{flag:'wx',mode:0o600});await rename(temporary,file);}
 finally{await fs.unlink(temporary).catch(()=>{});}
 return JSON.parse(data);
}
export function createSnapshotServer({file,extensionId,alerts}){
 if(!/^[a-p]{32}$/.test(extensionId||''))throw Error('Set SNAPSHOT_EXTENSION_ID to the installed extension ID');
 return http.createServer(async(req,res)=>{
  const reply=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  if(req.method!=='POST'||req.url!=='/ingest')return reply(404,{error:'not found'});
  if(req.headers.origin!==`chrome-extension://${extensionId}`||req.headers['content-type']!=='application/json')return reply(403,{error:'forbidden'});
  let chunks=[],size=0;try{
   for await(const chunk of req){size+=chunk.length;if(size>2_000_000)return reply(413,{error:'too large'});chunks.push(chunk);}
   const input=JSON.parse(Buffer.concat(chunks));
   if(alerts)await alerts(input);
   const result=await writeSnapshot(file,input);
   reply(200,{exportedAt:result.exportedAt});
  }catch{return reply(400,{error:'invalid or unwritable snapshot'});}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.env.HOUSING_SNAPSHOT_FILE;if(!file||!path.isAbsolute(file))throw Error('HOUSING_SNAPSHOT_FILE must be an absolute path');
 let alerts;
 if(process.env.AHI_ALPHA_STATE){
  const {startPrivateAlpha}=await import('../cloud/private-alpha.js');
  alerts=await startPrivateAlpha(process.env.AHI_ALPHA_STATE);
 }
 const server=createSnapshotServer({file,extensionId:process.env.SNAPSHOT_EXTENSION_ID,alerts:alerts?.ingest});server.listen(8766,'127.0.0.1',()=>console.log('Local snapshot receiver listening on 127.0.0.1:8766'));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{alerts?.close();server.close();});
}
