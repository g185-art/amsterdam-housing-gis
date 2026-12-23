import {readCloudV0} from './v0.js';
import http from 'node:http';import {pathToFileURL} from 'node:url';
import {configuration} from './config.js';import {poolFor,migrate} from './database.js';
const healthSQL=`SELECT target_id,building_id,enabled,CASE WHEN enabled AND status LIKE 'healthy_%' AND (last_check_at IS NULL OR last_check_at < now() - interval_ms * interval '1 millisecond' * 2.5) THEN 'unverified' ELSE status END AS status,last_check_at,last_successful_check_at,next_check_at,last_error,room_types_found,listings_found FROM monitor_state ORDER BY target_id`;
export function createAPI(pool){return http.createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 const reply=(code,value)=>{res.writeHead(code);res.end(JSON.stringify(value));};
 if(req.method!=='GET')return reply(405,{error:'Read-only API'});
 try{const url=new URL(req.url,'http://localhost'),path=url.pathname;
 if(path==='/api/v0')return reply(200,await readCloudV0(pool));
 if(path==='/api/health'){await pool.query('SELECT 1');return reply(200,{status:'ok',service:'api'});}
 if(path==='/api/monitor/status')return reply(200,{targets:(await pool.query(healthSQL)).rows});
 if(path==='/api/buildings')return reply(200,{buildings:(await pool.query('SELECT data FROM buildings ORDER BY id')).rows.map(r=>r.data)});
 const match=path.match(/^\/api\/buildings\/([^/]+)$/);
 if(match){const {rows}=await pool.query('SELECT data FROM buildings WHERE id=$1',[decodeURIComponent(match[1])]);return reply(rows.length?200:404,rows.length?rows[0].data:{error:'Building not found'});}
 if(path==='/api/listings'||path==='/api/availability'){
 const limit=Math.min(500,Math.max(1,Number.parseInt(url.searchParams.get('limit') || '100')||100));const building=url.searchParams.get('building_id');const available=path==='/api/availability';
 const query=`SELECT l.data,l.uncertain_since FROM listings l JOIN monitor_state m ON m.target_id=l.target_id WHERE ($1::text IS NULL OR l.building_id=$1) ${available?"AND m.enabled AND m.status LIKE 'healthy_%' AND m.last_check_at >= now()-m.interval_ms*interval '1 millisecond'*2.5 AND l.last_seen_at>=m.last_check_at AND l.uncertain_since IS NULL AND l.data->>'availability_status'='available'":''} ORDER BY l.last_seen_at DESC,l.id LIMIT $2`;
 const {rows}=await pool.query(query,[building,limit]);const targets=(await pool.query(healthSQL)).rows.filter(t=>!building||t.building_id===building);
 return reply(200,{listings:rows.map(r=>({...r.data,uncertain_since:r.uncertain_since})),targets,coverage_verified:targets.some(t=>t.enabled)&&targets.filter(t=>t.enabled).every(t=>t.status.startsWith('healthy_')),limit});
 }
 reply(404,{error:'Not found'});
 }catch{reply(503,{error:'Data temporarily unavailable'});}
 });}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const config=configuration(),pool=poolFor(config.databaseUrl);await migrate(pool);const server=createAPI(pool);server.listen(config.port,process.env.HOST || '0.0.0.0',()=>console.log(JSON.stringify({event:'api_started',port:config.port})));for(const name of ['SIGTERM','SIGINT'])process.once(name,()=>server.close(()=>pool.end()));}
