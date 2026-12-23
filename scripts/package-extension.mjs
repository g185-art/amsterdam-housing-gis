// Small deterministic ZIP32 for this fixed set of ASCII runtime paths. Node 22+.
// No system zip dependency in the slim site builder. No profiles or working tree scan.
import {readFile,realpath,lstat,writeFile} from 'node:fs/promises';
import {crc32,deflateRawSync} from 'node:zlib';
import {join} from 'node:path';
function fields(...values){
 const b=Buffer.alloc(values.length*4);
 values.forEach((n,i)=>b.writeUInt32LE(n,i*4));
 return b;
}
function shorts(...values){
 const b=Buffer.alloc(values.length*2);
 values.forEach((n,i)=>b.writeUInt16LE(n,i*2));
 return b;
}
export async function packageExtension(source,destination){
 const root=await realpath(source);
 const files=(await readFile(new URL('./extension-files.txt',import.meta.url),'utf8')).trim().split(/\r?\n/);
 if(new Set(files).size!==files.length||files.length>=65535)throw Error('Invalid file list');
 const local=[],central=[];
 let offset=0;
 for(const file of files){
  if(!/^[a-z0-9][a-z0-9._/-]*$/i.test(file)||file.split('/').includes('..'))throw Error('Invalid extension path');
  const path=join(root,file);
  if(await realpath(path)!==path||!(await lstat(path)).isFile())throw Error('Unsafe extension file: '+file);
  const name=Buffer.from(file),data=await readFile(path),compressed=deflateRawSync(data);
  if(file==='manifest.json'){
   const manifest=JSON.parse(data);
   for(const dep of [manifest.background.service_worker,manifest.options_page,manifest.action.default_popup,...manifest.content_scripts.flatMap(s=>s.js)]){
    if(!files.includes(dep))throw Error('Missing extension dependency: '+dep);
   }
  }
  // version 2.0, deflate, fixed DOS date 1980-01-01, no extra fields.
  const header=Buffer.concat([shorts(20,0,8,0,33),fields(crc32(data),compressed.length,data.length),shorts(name.length,0)]);
  const entry=Buffer.concat([fields(0x04034b50),header,name,compressed]);
  local.push(entry);
  central.push(fields(0x02014b50),shorts(20),header,shorts(0,0,0),fields(0,offset),name);
  offset+=entry.length;
 }
 const index=Buffer.concat(central);
 const end=Buffer.concat([fields(0x06054b50,0),shorts(files.length,files.length),fields(index.length,offset),shorts(0)]);
 await writeFile(destination,Buffer.concat([...local,index,end]),{flag:'wx'});
}
