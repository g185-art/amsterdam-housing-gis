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
test('website shows actual source times, drops stale room claims and preserves success on error',()=>{
 const now=900000;
 const source={tabId:33,lastChecked:now,lastGood:now,plans:{p:{name:'Test studio',sourceId:'1101760',status:'unavailable',checkedAt:now}}};
 const s={enabled:true,settings:{targetIds:['domain'],interval:60},sites:{domain:source}};
 const read=(at=now)=>siteSummary(s,at).rows[0];
 assert.equal(read().lastCheck,now);
 assert.equal(read().lastSuccess,now);
 assert.equal(read().status,'watchChecked');
 assert.equal(Object.values(read().rooms)[0],'noOpeningSeen');
 assert.deepEqual(read(now+180001).rooms,{});
 source.errorType='verification';source.paused=true;source.lastChecked=now+10;
 assert.equal(read(now+10).lastSuccess,now);
 assert.equal(read(now+10).lastCheck,now+10);
 assert.equal(read(now+10).status,'watchPaused');
 assert.equal(read(now).lastCheck,null);
});
test('first connection only attaches to missing AHI top-level receivers',async t=>{
 const {connectOpenWebsites}=await import('../outputs/Amsterdam-Housing-Watch/monitoring/site-summary.js');
 const seen=[],injected=[];
 const urls=['http://127.0.0.1:4187/#/atlas','https://amsterdam-housing-intelligence.housing-watch.workers.dev/index.html','http://127.0.0.1:8765/','https://example.com/','http://127.0.0.1:4187/other'];
 globalThis.chrome={tabs:{query:async()=>urls.map((url,id)=>({id,url})),sendMessage:async id=>{seen.push(id);if(id===0)return true;throw Error('no receiver');}},scripting:{executeScript:async spec=>injected.push(spec)}};
 t.after(()=>delete globalThis.chrome);
 await connectOpenWebsites();
 assert.deepEqual(seen,[0,1]);
 assert.deepEqual(injected,[{target:{tabId:1,frameIds:[0]},files:['website-status.js']}]);
});

test('experimental Xior checks never publish positive or negative room signals',()=>{
 const now=900000;
 for(const [key,sourceId] of [['xior-karspeldreef','32249'],['xior-naritaweg','123']]){
  for(const status of ['available','unavailable']){
   const site={tabId:7,lastChecked:now,lastGood:now,plans:{p:{name:'Studio',sourceId,status,checkedAt:now}}};
   const row=siteSummary({enabled:true,settings:{targetIds:[key]},sites:{[key]:site}},now).rows[0];
   assert.equal(row.id,key);
   assert.equal(row.status,'watchChecked');
   assert.deepEqual(row.rooms,{});
  }
 }
});
test('new session and future timestamps cannot revive cached availability',()=>{
 const now=900000, plan={name:'Studio',sourceId:'1101760',status:'available',checkedAt:now};
 const site={tabId:3,lastChecked:now,lastGood:now,sessionStart:now-10,plans:{p:plan}};
 const read=()=>siteSummary({enabled:true,settings:{targetIds:['domain']},sites:{domain:site}},now).rows[0];
 assert.equal(read().rooms['domain-south-east:type:1101760'],'watchReview');
 for(const time of [now-11,now+1]){plan.checkedAt=time;assert.equal(read().status,'watchWaiting');assert.deepEqual(read().rooms,{});}
});
