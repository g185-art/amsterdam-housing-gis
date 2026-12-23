import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
const validId=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
function expected(context){if(!context||!validId(context.runtimeId)||!['production','private-pilot'].includes(context.mode))throw Error('Explicit valid runtime identity required');return context;}
export async function readRuntimeProvenance(client){
 const {rows:[row]}=await client.query('SELECT runtime_id,mode FROM email_runtime_identity WHERE id=1');
 return row?{runtimeId:row.runtime_id,mode:row.mode}:null;
}
export async function assertRuntimeProvenance(client,context){
 expected(context);const actual=await readRuntimeProvenance(client);
 if(!actual||actual.runtimeId.toLowerCase()!==context.runtimeId.toLowerCase()||actual.mode!==context.mode)throw Error('Email database runtime identity mismatch');return actual;
}
export function runtimeExpectation(env){return expected({runtimeId:env.EMAIL_RUNTIME_ID,mode:env.EMAIL_RUNTIME_MODE});}
// Deliberate provisioning operation, never called by a collector, API or dispatcher startup.
export async function provisionRuntimeProvenance(pool,context){
 expected(context);const client=await pool.connect();
 try{await client.query('BEGIN');await client.query("SELECT pg_advisory_xact_lock(hashtext('housing-email-runtime-bind'))");
  const prior=await readRuntimeProvenance(client);if(prior){await assertRuntimeProvenance(client,context);await client.query('COMMIT');return prior;}
  await client.query('INSERT INTO email_runtime_identity(id,runtime_id,mode) VALUES(1,$1,$2)',[context.runtimeId,context.mode]);await client.query('COMMIT');return context;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv[2]!=='bind'||process.env.EMAIL_BIND_DATABASE!=='true')throw Error('Explicit database binding authorization required');
 const {poolFor,migrate}=await import('./database.js');const pool=poolFor(process.env.DATABASE_URL);
 try{await migrate(pool);await provisionRuntimeProvenance(pool,runtimeExpectation(process.env));console.log(JSON.stringify({operation:'email-runtime-bind',status:'bound'}));}finally{await pool.end();}
}
