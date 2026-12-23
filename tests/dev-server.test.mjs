import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

async function start(port='0') {
 const child=spawn(process.execPath,['scripts/serve-gis.mjs'],{
  cwd:new URL('../',import.meta.url),env:{...process.env,GIS_PREVIEW_PORT:port},stdio:['ignore','pipe','pipe']
 });
 let output='';
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error('Server startup timed out: '+output));},5000);
  child.once('error',e=>{clearTimeout(timer);reject(e);});
  child.once('exit',code=>{clearTimeout(timer);reject(Error('Server exited: '+code+' '+output));});
  child.stderr.on('data',chunk=>{output+=chunk;});
  child.stdout.on('data',chunk=>{
   output+=chunk;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);
   if(match){clearTimeout(timer);resolve(match[0]);}
  });
 });
 return {child,url};
}
async function stop(child){const exited=once(child,'exit');child.kill('SIGTERM');await exited;}
test('static dev server serves GIS assets and restarts without backend services',async()=>{
 let server=await start();
 try{
  for(const [path,type] of [['/','text/html'],['/index.html','text/html'],['/website/catalog.json','application/json'],['/website/app.js','text/javascript'],['/gis.html','text/html'],['/gis.css','text/css'],['/gis/page.js','text/javascript'],['/manifest.json','application/json'],['/gis/exports/student_housing.geojson','application/geo+json']]){
   const response=await fetch(server.url+path);
   assert.equal(response.status,200,path);assert.ok(response.headers.get('content-type').startsWith(type),path);
   if(path.endsWith('.geojson'))assert.equal((await response.json()).type,'FeatureCollection');
   else {const text=await response.text();assert.ok(text.length>0);if(path==='/')assert.ok(text.includes('website/app.js'));}
  }
  assert.equal(server.child.exitCode,null);
  const port=new URL(server.url).port;
  await stop(server.child);server=await start(port);
  assert.equal((await fetch(server.url+'/gis.html')).status,200);
 }finally{if(server.child.exitCode===null)await stop(server.child);}
});
