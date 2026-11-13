import test from 'node:test';
import assert from 'node:assert/strict';
import edge from '../edge/worker.mjs';
import {snapshotPublisher} from '../cloud/snapshot-publisher.js';
import {transport} from '../cloud/transport.js';
import {websiteFixture} from './helpers/website-fixture.mjs';

test('publishes a validated V0 snapshot and exposes only its exact GET route', async () => {
 const snapshot=websiteFixture(Date.now());
 let stored;
 const publish=snapshotPublisher({CF_ACCOUNT_ID:'a'.repeat(32),CF_KV_NAMESPACE_ID:'b'.repeat(32),CF_KV_WRITE_TOKEN:'test'},
  async (url,options)=>{
   assert.equal(options.method,'PUT');
   assert.equal(options.redirect,'error');
   assert.match(url,/\/values\/v0\?expiration_ttl=86400$/);
   stored=options.body;
   return Response.json({success:true});
  });
 const env={PUBLIC_SNAPSHOT:{get:async()=>stored}};
 const request=(path,method)=>edge.fetch(new Request('https://example.test'+path,{method}),env);
 assert.equal((await request('/api/v0')).status,503);
 await assert.rejects(publish({contractVersion:'wrong'},AbortSignal.timeout(1000)));
 await publish(snapshot,AbortSignal.timeout(1000));
 assert.deepEqual(await (await request('/api/v0')).json(),snapshot);
 assert.equal((await request('/api/v0','POST')).status,405);
 for (const path of ['/api/v0?debug=1','/validation.html','/dashboard.html','/local-bridge.js']) {
  assert.equal((await request(path)).status,404);
 }
});

test('scheduled HTTP acquisition stops on access denial without retry or redirect', async () => {
 let requests=0;
 const collector=transport({fetcher:async (_url,options)=>{
  requests++;
  assert.equal(options.redirect,'manual');
  return new Response('',{status:403});
 }});
 const result=await collector.check({id:'domain',mode:'http'},{maxRequests:1,signal:AbortSignal.timeout(1000)});
 assert.equal(result.error,'verification');
 assert.equal(result.requests[0].http_status,403);
 assert.equal(requests,1);
});

test('E1 requires no snapshot binding and keeps unavailable data distinct from empty inventory', async () => {
 const response = await edge.fetch(new Request('https://example.test/api/v0'), {});
 assert.equal(response.status,503);
 assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await response.json(),{error:'Snapshot unavailable'});
});

test('scheduled transport refuses an unapproved endpoint before contacting it', async () => {
 const collector = transport({fetcher: () => assert.fail('Unexpected source request')});
 const result = await collector.check({id:'student-experience', mode:'http'}, {
  maxRequests:1,
  allowedUrls:new Set(['https://studentexperience.com/studios?locationId=99&los=shortstay'])
 });
 assert.equal(result.error, 'network');
 assert.equal(result.plans.length, 0);
});

test('scoped Minervahaven collection rejects partial HTML before it can update history', async () => {
 const url='https://studentexperience.com/studios?locationId=2&los=shortstay';
 const collector=transport({fetcher:async ()=>new Response(`
  <form id="filterForm"><select id="shortstay-location"><option selected value="2"></option></select></form>
  <a class="studio" href="/studio-types/11?academicTermId=1646">
   <span class="studio-title-location">Amsterdam Minervahaven</span>
   <span class="studio-title-type">Studio</span><span class="button">More info</span>
  </a>`)});
 const sample=await collector.check({id:'student-experience',mode:'http'}, {maxRequests:1,allowedUrls:new Set([url])});
 assert.equal(sample.error,'structure');
 assert.equal(sample.requests[0].http_status,200);
 assert.deepEqual(sample.plans,[]);
});
