import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

// One explicit card only. Never sum terms or infer building inventory.
export function signal(row,now=Date.now()){
 if(row?.phase!=='degraded'||row.error!=='partial'||row.http!=null||
    !Array.isArray(row.hints)||row.hints.length!==1)return null;
 const {remaining,observedAt,term}=row.hints[0]??{};
 if(!Number.isSafeInteger(remaining)||remaining<1||!/^\d+$/.test(String(term))||
    !Number.isSafeInteger(observedAt)||observedAt!==row.check||
    !Number.isSafeInteger(row.load)||row.load>=observedAt||
    observedAt>now||now-observedAt>=300000)return null;
 return {remaining,observedAt};
}

const dist=fileURLToPath(new URL('../work/website-dist/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.zip':'application/zip'};
if(process.argv[1]===fileURLToPath(import.meta.url)){
 createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.headers.host!=='127.0.0.1:4187'||req.method!=='GET'||req.headers['sec-fetch-site']==='cross-site'){
   res.writeHead(403).end();return;
  }
  if(req.url==='/api/lead'){
   // A running preview can be rebuilt in another mode. Fail closed during builds.
   const index=await readFile(join(dist,'index.html'),'utf8').catch(()=>'');
   if(!index.includes('data-public-site="true"')||index.includes('data-portfolio="true"')){res.writeHead(404).end();return;}
   let result=null;
   try{result=signal(JSON.parse(await readFile(join(homedir(),'.ahi-minervahaven/status.json'),'utf8')));}catch{}
   res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result));return;
  }
  const path=req.url==='/'?'index.html':req.url.slice(1);
  const mime=types[extname(path)];
  if(!mime||!/^([\w.-]+\/)*[\w.-]+$/.test(path)||path.includes('..')){res.writeHead(404).end();return;}
  try{
   let body=await readFile(join(dist,path));
   if(path==='index.html')body=body.toString().replace('<body ','<body data-preview="true" ');
   res.writeHead(200,{'Content-Type':mime}).end(body);
  }catch{res.writeHead(404).end();}
 }).listen(4187,'127.0.0.1',()=>console.log('AHI http://127.0.0.1:4187/'));
}
