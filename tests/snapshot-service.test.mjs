import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
import {sanitizeSnapshot,writeSnapshot,createSnapshotServer} from '../scripts/snapshot-service.mjs';
import {websiteFixture} from './helpers/website-fixture.mjs';
import {buildingAvailability} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
const time=Date.parse('2026-10-15T12:00:00.000Z');
test('snapshot strips extra fields and history, preserves observation time and expires',()=>{
 const input=websiteFixture(time);input.listings[0].cookie='secret';input.cookie='secret';
 const out=sanitizeSnapshot(input);assert.equal(out.cookie,undefined);assert.equal(out.listings[0].cookie,undefined);assert.deepEqual(out.history,[]);
 assert.equal(out.listings[0].observed_at,input.listings[0].observed_at);
 assert.equal(buildingAvailability(out,'domain-south-east',time).kind,'available');assert.equal(buildingAvailability(out,'domain-south-east',time+180001).kind,'unverified');
 assert.throws(()=>sanitizeSnapshot({...input,contractVersion:'1'}));
});
test('failed replacement keeps the previous complete snapshot',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'housing-snapshot-')),file=path.join(dir,'v0.json');
 try{await writeSnapshot(file,websiteFixture(time));const before=await fs.readFile(file,'utf8');
 await assert.rejects(writeSnapshot(file,websiteFixture(time),{rename:async()=>{throw Error('disk');}}),/disk/);
 assert.equal(await fs.readFile(file,'utf8'),before);assert.deepEqual(await fs.readdir(dir),['v0.json']);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
test('receiver rejects wrong origin and accepts configured extension',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'housing-receiver-')),file=path.join(dir,'v0.json');const id='a'.repeat(32),server=createSnapshotServer({file,extensionId:id});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${server.address().port}/ingest`;
 try{const post=origin=>fetch(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(websiteFixture(time))});
 assert.equal((await post('https://example.test')).status,403);assert.equal((await post(`chrome-extension://${id}`)).status,200);
 const saved=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(saved.snapshot.listings[0].observed_at,websiteFixture(time).listings[0].observed_at);
 }finally{await new Promise(resolve=>server.close(resolve));await fs.rm(dir,{recursive:true,force:true});}
});


test('website client reads exported snapshot and observes expiry',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'housing-web-')),file=path.join(dir,'v0.json');
 try{await writeSnapshot(file,websiteFixture(time));const saved=JSON.parse(await fs.readFile(file,'utf8'));
 const {createWebsiteClient}=await import('../outputs/Amsterdam-Housing-Watch/model/website-client.js');
 const client=createWebsiteClient({location:{href:'https://example.test/',origin:'https://example.test'},fetcher:async url=>new Response(JSON.stringify(String(url).endsWith('config.json')?{v0Endpoint:'/api/v0'}:saved.snapshot))});
 const data=await client.readLive();assert.equal(buildingAvailability(data,'domain-south-east',time).kind,'available');assert.equal(buildingAvailability(data,'domain-south-east',time+180001).kind,'unverified');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
