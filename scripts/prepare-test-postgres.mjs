// Restore only the pinned native package's local library links after --ignore-scripts.
// No download, database connection, or package lifecycle script is executed.
import {readFile,symlink} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,resolve,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function prepareTestPostgres(){
 const require=createRequire(import.meta.resolve('embedded-postgres'));
 const entry=require.resolve(`@embedded-postgres/${process.platform}-${process.arch}`);
 const root=resolve(dirname(entry),'..'),native=resolve(root,'native');
 let links;
 try{links=JSON.parse(await readFile(resolve(native,'pg-symlinks.json'),'utf8'));}
 catch(error){if(error.code==='ENOENT')return;throw error;}
 if(!Array.isArray(links))throw Error('Invalid native test package link manifest');
 for(const link of links){
  if(typeof link.source!=='string'||typeof link.target!=='string')throw Error('Invalid native test package link');
  const source=resolve(root,link.source),target=resolve(root,link.target);
  if(![source,target].every(path=>path.startsWith(native+sep)))throw Error('Native test package link escapes its directory');
  try{await symlink(relative(dirname(target),source),target);}
  catch(error){if(error.code!=='EEXIST')throw error;}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await prepareTestPostgres();
