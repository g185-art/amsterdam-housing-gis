import assert from 'node:assert/strict';
import test from 'node:test';
import {OPTIONS} from '../outputs/Amsterdam-Housing-Watch/config.js';
test('18 choices, exact paths, no cross-property or generic booking claims',()=>{
 assert.equal(Object.keys(OPTIONS).length,18);
 const city=OPTIONS['social-city'];
 const page={title:'Student room in Amsterdam centre',location:{href:city.url},body:{innerText:'All-inclusive student rooms in Amsterdam City. No rooms available in Amsterdam City. We still have rooms available in Amsterdam West. Book your room today. Rooms are available now'}};
 assert.equal(city.parse(page).pageSignal,'noHomes');
 assert.equal(OPTIONS['social-west'].parse(page).error,'structure');
 page.body.innerText='All-inclusive student rooms in Amsterdam City. Book now!';
 assert.equal(city.parse(page).pageSignal,'noticeOnly');
 page.body.innerText='Access denied';
 assert.equal(city.parse(page).error,'verification');
});
test('directory counts require all homes and no active filters',()=>{
 const watch=OPTIONS['h2s-java'];
 const label=(innerText,checked)=>({innerText,getClientRects:()=>[1],querySelector:()=>({checked})});
 const labels=[label('All homes\n30',true),label('Java Eiland\n0',false)];
 const doc={location:{href:watch.url},title:'Choose your new home · Netherlands · Codomo',body:{innerText:''},querySelectorAll:()=>labels};
 assert.deepEqual(watch.parse(doc).signals,{'h2s-java':0});
 labels.push(label('Amsterdam',true));
 assert.equal(watch.parse(doc).error,'structure');
 assert.equal(watch.matches(watch.url+'?city=Amsterdam'),false);
});

import {watchMode} from '../outputs/Amsterdam-Housing-Watch/model/watch-mode.js';
import {watchKey} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {siteSummary} from '../outputs/Amsterdam-Housing-Watch/monitoring/site-summary.js';
import {monitorSnapshot} from '../outputs/Amsterdam-Housing-Watch/monitoring/status.js';
import {readFileSync} from 'node:fs';

test('18 unique building identities match the packaged catalog and monitor modes',()=>{
 const profiles=JSON.parse(readFileSync('outputs/Amsterdam-Housing-Watch/website/catalog.json')).profiles;
 const ids=Object.values(OPTIONS).map(x=>x.building_id);
 assert.deepEqual(ids.sort(),Object.keys(profiles).sort());
 assert.equal(Object.values(profiles).flatMap(p=>p.catalogRooms).length,81);
 assert.deepEqual(Object.fromEntries(Object.entries(Object.groupBy(ids,watchMode)).map(([k,v])=>[k,v.length])),
  {watchAuto:2,watchAdvert:1,watchNotice:12,watchManualOnly:3});
 for(const target of Object.values(OPTIONS))assert.equal(!!target.pageOnly,watchMode(target.building_id)==='watchNotice');
 assert.equal(watchMode('future-site'),'staticOnly');
});
test('actual Canvas title and contradictory announcements do not yield spurious vacancies',()=>{
 const canvas=OPTIONS['canvas-diemen'];
 const doc={title:'Student accommodation in Diemen close to Amsterdam',location:{href:canvas.url},body:{innerText:'We don’t have any homes available at the moment'},querySelectorAll:()=>[]};
 assert.equal(canvas.parse(doc).pageSignal,'noHomes');
 doc.body.innerText+='\nHomes available now';
 assert.equal(canvas.parse(doc).error,'structure');
 const se=OPTIONS['se-amstel'];
 assert.equal(se.parse({title:'Student Experience Amstel',location:{href:se.url},body:{innerText:'Studios available in Amsterdam Amstel\nFully booked'}}).pageSignal,'noticeOnly');
 const west=OPTIONS['social-west'];
 assert.equal(west.parse({title:'Student room in Amsterdam West',location:{href:west.url},body:{innerText:'All-inclusive student rooms in Amsterdam West\nNot true: Rooms are available now\nBook your room today'}}).pageSignal,'noticeOnly');
});
test('72 virtual hours at one minute intervals: grouping, failures, expiry, pause and recovery',()=>{
 const state={enabled:true,settings:{targetIds:Object.keys(OPTIONS),interval:60},sites:{}};
 const grouped=new Set(state.settings.targetIds.map(id=>watchKey(state,id)));
 assert.equal(grouped.size,13);
 const counts=Object.fromEntries(state.settings.targetIds.filter(id=>id.startsWith('h2s-')).map(id=>[id,0]));
 for(let i=0;i<4320;i++){
  const now=Date.UTC(2026,11,20)+i*60000;
  const phase=i%60;
  for(const id of grouped){
   if(phase>=20&&phase<30)continue;
   state.sites[id]={tabId:1,counts,pageSignal:'noticeOnly',lastChecked:now,lastGood:now,paused:phase===10,
    failures:phase===11?1:0,plans:OPTIONS[id].pageOnly?{}:{one:{sourceId:'1',name:'Offline',checkedAt:now,status:'unavailable'}}};
  }
  const result=siteSummary(state,now);
  assert.equal(result.rows.length,18);
  assert.equal(new Set(result.rows.map(r=>r.id)).size,18);
  assert.equal(monitorSnapshot(state,now).available.length,0);
  if(phase===10||phase===11||phase>=24&&phase<30)assert.ok(result.rows.every(r=>!['watchChecked','pageWatch'].includes(r.status)));
  if(phase===30)assert.ok(result.rows.every(r=>['watchChecked','pageWatch'].includes(r.status)));
 }
 state.enabled=false;
 assert.deepEqual(siteSummary(state),{enabled:false,rows:[]});
});
