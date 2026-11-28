import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {trackTestPool,endTestPool} from './helpers/postgres-cleanup.mjs';
test('disposable server teardown waits for client end after pool.end resolves early',async()=>{
 const pool=trackTestPool(Object.assign(new EventEmitter(),{end:async()=>{}}));
 const client=new EventEmitter();pool.emit('connect',client);let closed=false;
 const closing=endTestPool(pool).then(()=>{closed=true;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(closed,false,'must not stop server before socket end');
 client.emit('end');await closing;assert.equal(closed,true);
});
test('pool shutdown errors remain failures rather than being swallowed',async()=>{
 const pool=trackTestPool(Object.assign(new EventEmitter(),{end:async()=>{throw Error('active failure');}}));
 await assert.rejects(endTestPool(pool),/active failure/);
 assert.equal(pool.listenerCount('error'),0,'active pool errors must remain visible');
});
