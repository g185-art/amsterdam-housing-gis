import test from 'node:test';
import assert from 'node:assert/strict';
import {siteSummary,websiteSender} from '../outputs/Amsterdam-Housing-Watch/monitoring/site-summary.js';
test('status requests restricted to the two top-level AHI pages',()=>{
 const sender={url:'http://127.0.0.1:4187/#/map',frameId:0,tab:{id:1}};
 assert.ok(websiteSender(sender));
 assert.ok(websiteSender({...sender,url:'https://amsterdam-housing-intelligence.housing-watch.workers.dev/'}));
 for(const url of ['http://127.0.0.1:8765/','http://127.0.0.1:4187/other','https://attacker.invalid/'])assert.ok(!websiteSender({...sender,url}));
 assert.ok(!websiteSender({...sender,frameId:2}));
});
test('checking only while a selected tab is loading, no history or secrets',()=>{
 const now=900000;
 const s={enabled:true,settings:{targetIds:['domain']},sites:{domain:{tabId:45,pendingSince:now-1000,status:'secret'}},events:['secret']};
 const read=()=>siteSummary(s,now).rows[0];
 assert.equal(read().status,'watchChecking');
 assert.ok(!JSON.stringify(read()).includes('secret'));
 s.sites.domain.paused=true;assert.equal(read().status,'watchPaused');
 s.sites.domain.paused=false;s.sites.domain.pendingSince=now-46000;
 assert.equal(read().status,'watchWaiting');
 s.sites.domain.errorType='network';assert.equal(read().status,'watchFailed');
 s.enabled=false;assert.deepEqual(siteSummary(s),{enabled:false,rows:[]});
});
