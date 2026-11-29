import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {configuration} from '../cloud/config.js';import {classify} from '../cloud/store.js';import {transport} from '../cloud/transport.js';
test('exactly five canonical targets, independent conservative intervals, invalid configuration fails',()=>{const c=configuration({});assert.equal(c.targets.length,5);assert.ok(c.targets.every(t=>!t.enabled));assert.ok(configuration({MONITOR_TARGETS:''}).targets.every(t=>!t.enabled));assert.ok(c.targets.every(t=>t.interval>=60000));assert.equal(c.targets.filter(t=>t.mode==='browser').length,2);assert.throws(()=>configuration({MONITOR_TARGETS:'campus'}));assert.throws(()=>configuration({DOMAIN_INTERVAL_SECONDS:'1'}));});
test('source health never converts failed or unverified samples into empty inventory',()=>{for(const [r,status] of [[{error:'network'},'network_error'],[{error:'structure'},'parser_error'],[{error:'verification'},'unverified'],[{plans:[]},'parser_error'],[{plans:[{status:'unknown'}]},'unverified'],[{plans:[{status:'unavailable'}]},'healthy_no_availability'],[{plans:[{status:'available'}]},'healthy_available']])assert.equal(classify(r),status);});
test('HTTP collector reuses real adapters and propagates denied/network/malformed responses',async()=>{
 const t=configuration({}).targets.find(t=>t.id==='student-experience');
 const html=fs.readFileSync('data/raw/live-audit-2026-09-24/student-experience-dom.html','utf8');
 const good=transport({fetcher:async()=>new Response(html)});assert.equal(classify(await good.check(t)),'healthy_available');
 const bad=transport({fetcher:async()=>new Response('denied',{status:403})});assert.equal(classify(await bad.check(t)),'unverified');
 const broken=transport({fetcher:async()=>new Response('<html>changed</html>')});assert.equal(classify(await broken.check(t)),'parser_error');
 const offline=transport({fetcher:async()=>{throw Error('offline');}});assert.equal(classify(await offline.check(t)),'network_error');
 assert.equal(typeof globalThis.chrome,'undefined');
});
