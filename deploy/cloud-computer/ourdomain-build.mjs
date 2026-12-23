import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';
const source=fileURLToPath(new URL('../../outputs/Amsterdam-Housing-Watch/',import.meta.url));
export async function build(dir,verify=false,southOnly=false){
 if(!dir||!isAbsolute(dir))throw Error('Specify an absolute, unused private extension path');
 const ids=southOnly?['domain']:['domain','domain-diemen'];
 const urls=ids.map(id=>{
  if(!TARGETS[id]?.active)throw Error('Inactive target');
  return TARGETS[id].applicationUrl;
 });
 const manifest=JSON.parse(await readFile(join(source,'manifest.json')));
 const hosts=['http://127.0.0.1/*',...urls.map(url=>new URL(url).origin+'/*')];
 if(!hosts.every(h=>manifest.host_permissions.includes(h)))throw Error('Unexpected permissions');
 manifest.host_permissions=hosts;
 // The private sampler needs only the localhost bridge, never the public site connector.
 manifest.content_scripts=manifest.content_scripts.filter(s=>!s.js.includes("website-status.js"));
 const matches=[hosts[0],...urls.map(url=>url+'*')];
 for(const script of manifest.content_scripts)script.matches=script.matches.filter(m=>matches.includes(m));
 if(!matches.every(m=>manifest.content_scripts.some(s=>s.matches.includes(m))))throw Error('Missing content script');
 const config=await readFile(join(source,'config.js'),'utf8');
 const original='export const ACTIVE_SITES = activeAdapters;';
 if(!config.includes(original))throw Error('Review scheduler configuration');
 const restricted=config.replace(original,
  'export const ACTIVE_SITES = Object.freeze(Object.fromEntries('+JSON.stringify(ids)+'.map(id=>[id,activeAdapters[id]])));');
 const encoded=JSON.stringify(manifest,null,2);
 if(verify){
  if(await readFile(join(dir,'manifest.json'),'utf8')!==encoded||
     await readFile(join(dir,'config.js'),'utf8')!==restricted)
   throw Error('Expected the matching OurDomain-only build');
  return;
 }
 await mkdir(dir,{mode:0o700});
 // Write the restricted manifest last. An interrupted copy cannot be loaded.
 await cp(source,dir,{recursive:true,filter:p=>p!==join(source,'manifest.json')});
 await writeFile(join(dir,'config.js'),restricted);
 await writeFile(join(dir,'manifest.json'),encoded);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await build(process.argv[2],process.argv[3]==='--verify');
