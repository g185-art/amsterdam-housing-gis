import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {parseHTML} from 'linkedom';
import {providers} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
const dir='data/raw/live-audit-2026-09-24/';const doc=name=>parseHTML(fs.readFileSync(dir+name,'utf8')).document;
test('current official snapshots expose all published types and never template units',()=>{
 for(const [id,n] of [['domain',10],['domain-diemen',6],['student-experience',1],['xior-karspeldreef',3],['xior-naritaweg',4]]){
 const r=providers[id].parse(doc(id+'-dom.html'));assert.equal(r.error,null,id);assert.equal(r.plans.filter(p=>!p.entityType||p.entityType==='floorplan').length,n,id);
 if(id.startsWith('xior'))assert.ok(r.plans.every(p=>p.status==='unavailable'&&!p.providerListingId));
 }
});
test('real Diemen unit has native identity, observed price/area and no fabricated date',()=>{
 const a=providers['domain-diemen'];const plans=a.parseUnits(doc('domain-diemen-units-dom.html'),{sourceId:'1106316',name:'Executive Studio | Furnished'},a.url.replace('floorplans','availableunits'));
 assert.equal(plans.length,1);const l=a.normalize(plans[0],Date.now());assert.equal(l.entity_type,'unit');assert.equal(l.provider_listing_id,'211038');assert.equal(l.room_number,'6802');assert.equal(l.rent,1399);assert.equal(l.size_m2,33.78);assert.equal(l.available_from,null);
});
test('published range and furnished state retained; SE term is not assumed current move-in',()=>{
 const a=providers['domain-diemen'],p=a.parse(doc('domain-diemen-dom.html')).plans[0],l=a.normalize(p,Date.now());assert.equal(l.size_min_m2,22);assert.equal(l.size_max_m2,30);assert.equal(l.capacity,1);assert.equal(l.furnished,true);
 const se=providers['student-experience'];const s=se.normalize(se.parse(doc('student-experience-dom.html')).plans[0],Date.now());assert.equal(s.monitoring_level,'advertisement');assert.equal(s.size_min_m2,20);assert.equal(s.contract_start,'2026-08-02');assert.equal(s.available_from,null);assert.equal(s.provider_listing_id,null);
});
import {diagnostics} from '../outputs/Amsterdam-Housing-Watch/monitoring/diagnostics.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
test('diagnostics distinguish confirmed empty, incomplete units, parser and network failure',()=>{
 const p={sourceId:'1',status:'unavailable'};
 assert.equal(diagnostics({plans:[p]}).available_units,null);
 assert.equal(diagnostics({plans:[p],complete_unit_types:['1']}).available_units,0);
 assert.equal(diagnostics({error:'network'}).status,'monitor_network_error');
 assert.equal(diagnostics({error:'structure'}).available_units,null);
 assert.equal(diagnostics({plans:[]}).status,'monitor_parse_error');
 assert.equal(diagnostics({plans:[p]}).http_status,null);
 assert.equal(diagnostics({plans:[p]}).last_request_time,null);
});
test('unit history deduplicates, detects changes, and removes only after complete successful response',()=>{
 const a=providers['domain-diemen'];let state=emptyHistory(a.id),n=0;
 const base={sourceId:'unit_211038',entityType:'unit',providerListingId:'211038',roomTypeId:'1106316',name:'Executive Studio',status:'available',rent:'€ 1399',availableDate:'2026-10-01',bookingUrl:a.url+'#unit1'};
 const observe=(plans,extra={})=>{const at=new Date(++n*60000).toISOString();const r=reduceObservation(state,{provider:a.id,observed_at:at,listings:plans.map(p=>a.normalize(p,at)),...extra});state=r.state;return r.events;};
 assert.equal(observe([base]).filter(e=>e.type==='NEW_LISTING').length,1);
 assert.equal(observe([base]).length,0);
 const changed={...base,rent:'€ 1400',availableDate:'2026-10-02',bookingUrl:a.url+'#unit2'};
 assert.deepEqual(observe([changed]).map(e=>e.type).sort(),['AVAILABILITY_DATE_CHANGED','BOOKING_URL_CHANGED','PRICE_CHANGED']);
 assert.equal(observe([], {error:'network',complete_unit_types:['1106316']}).length,0);
 assert.equal(observe([]).length,0);
 assert.equal(observe([],{complete_unit_types:['1106316']}).filter(e=>e.type==='LISTING_REMOVED').length,1);
 assert.equal(observe([changed]).filter(e=>e.type==='LISTING_RETURNED').length,1);
});
test('synthetic Xior positive contract matches current official generated DOM, not a verified live vacancy',()=>{
 const d=parseHTML(`<html><body><form id="yardi-modal-form"><label><input type="radio" name="room_type" data-room-id="32249" checked><span class="modal-room-name">Comfy</span><span class="modal-room-price">From €932,00 pm</span></label><div data-step="2" style="display: block">${['701','702'].map(id=>`<label><input name="selected_room" value="${id}" data-apply-url="https://example.securerc.co.uk/onlineleasing/application.aspx?UnitID=${id}"><span class="modal-room-option__detail--room"><span class="modal-room-option__text">${id}</span></span><span class="modal-room-option__detail--size"><span class="modal-room-option__text">21</span></span><span class="modal-room-option__detail--price"><span class="modal-room-option__text">932,00</span></span></label>`).join('')}</div></form></body></html>`).document;
 const a=providers['xior-karspeldreef'],r=a.parse(d);assert.equal(r.error,null);assert.equal(r.plans.length,3);assert.equal(r.plans.filter(p=>p.entityType==='unit').length,2);assert.equal(a.normalize(r.plans[1],0).rent,932);
 d.querySelector('input[name="selected_room"]').setAttribute('value','999');assert.equal(a.parse(d).error,'structure');
});
test('OD unit enrichment preserves good types on network/malformed responses and tracks explicit HTTP',async()=>{
 const a=providers['domain-diemen'],r=a.parse(doc('domain-diemen-dom.html'));const previous=globalThis.DOMParser;globalThis.DOMParser=class{parseFromString(s){return parseHTML(s).document;}};
 try{
 const denied=await a.enrich(null,r,async url=>{
  const query=new URL(url).searchParams;
  assert.equal(query.get('floorPlans'),'1106316');
  assert.deepEqual([...query.keys()].sort(),['floorPlans','myOlePropertyId']);
  return {ok:false,status:403};
 });
 assert.equal(denied.error,'verification');assert.equal(denied.requests.length,1);
 assert.equal(denied.requests[0].http_status,403);assert.deepEqual(denied.plans,[]);
 const good=await a.enrich(null,r,async()=>({ok:true,status:200,text:async()=>fs.readFileSync(dir+'domain-diemen-units-dom.html','utf8')}));
 assert.equal(good.partial,false);assert.equal(good.plans.filter(p=>p.entityType==='unit').length,1);assert.equal(good.requests[0].http_status,200);
 const bad=await a.enrich(null,r,async()=>({ok:false,status:503}));assert.equal(bad.partial,true);assert.equal(bad.requests.length,1);assert.equal(bad.requests[0].http_status,503);assert.ok(!bad.complete_unit_types.includes('1106316'));
 const broken=await a.enrich(null,r,async()=>({ok:true,status:200,text:async()=>'<html>layout changed</html>'}));assert.equal(broken.partial,true);assert.equal(diagnostics(broken).available_units,null);
 const failed=await a.enrich(null,r,async()=>{throw Error('offline');});assert.equal(failed.requests[0].success,false);assert.equal(failed.plans.length,6);
 }finally{globalThis.DOMParser=previous;}
});
