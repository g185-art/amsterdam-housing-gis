// Local read-only preview. No backend, monitor, account, or fake inventory.
import {spawn} from 'node:child_process';
import http from 'node:http';import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../outputs/Amsterdam-Housing-Watch/',import.meta.url)));
const types={'.woff2':'font/woff2','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.geojson':'application/geo+json','.wav':'audio/wav'};
const server=http.createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
  const url=new URL(req.url,'http://localhost');
  if(process.env.HOUSING_SNAPSHOT_FILE && url.pathname==='/api/v0'){
    const {snapshot}=JSON.parse(await fs.readFile(process.env.HOUSING_SNAPSHOT_FILE,'utf8'));
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:JSON.stringify(snapshot));return;
  }
  if(process.env.HOUSING_SNAPSHOT_FILE && url.pathname==='/website/config.json'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:JSON.stringify({v0Endpoint:'/api/v0'}));return;
  }
  const relative=decodeURIComponent(url.pathname)==='/'?'index.html':url.pathname==='/favicon.ico'?'icon.png':decodeURIComponent(url.pathname).slice(1);
  const file=path.resolve(root,relative);
  if(!file.startsWith(root+path.sep) || !Object.hasOwn(types,path.extname(file))){res.writeHead(404).end();return;}
  const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data);
 }catch{res.writeHead(404).end('Not found');}
});
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port is already in use. Stop the previous dev server or set GIS_PREVIEW_PORT.':error.message);process.exitCode=1;});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>process.exit(0));server.closeAllConnections();});
server.listen(Number(process.env.GIS_PREVIEW_PORT || 8765),'127.0.0.1',()=>{console.log('Housing monitor preview: http://127.0.0.1:'+server.address().port+'/\nHousing website. Live monitoring is optional. Keep this terminal open; press Ctrl+C to stop.');
 if(process.argv.includes('--open')&&process.platform==='win32'){
  const browser=spawn('cmd.exe',['/d','/c','start','',`http://127.0.0.1:${server.address().port}/`],{stdio:'ignore',windowsHide:true});
  browser.on('error',()=>console.error('Open the printed address in your browser.'));
 }
});
