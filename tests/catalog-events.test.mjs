import test from 'node:test';import assert from 'node:assert/strict';
import {SITES} from '../outputs/Amsterdam-Housing-Watch/config.js';
import {emptyHistory,reduceObservation} from '../outputs/Amsterdam-Housing-Watch/history/reducer.js';
test('catalog tracks unseen types and missing source entries without claiming they were rented',()=>{
 let state=emptyHistory('domain');let n=0;
 const observe=plans=>{const at=new Date(++n*60000).toISOString();state=reduceObservation(state,{provider:'domain',track_catalog:true,observed_at:at,listings:plans.map(p=>SITES.domain.normalize(p,at))}).state;};
 const p={sourceId:'1',name:'Sample',status:'unavailable',rent:''};
 observe([p]);assert.ok(state.events.some(e=>e.type==='ROOM_TYPE_DISCOVERED'));
 observe([]);observe([]);assert.equal(state.events.filter(e=>e.type==='SOURCE_ENTRY_MISSING').length,1);
 assert.equal(state.events.filter(e=>e.type==='LISTING_REMOVED').length,0);
 observe([p]);observe([]);assert.equal(state.events.filter(e=>e.type==='SOURCE_ENTRY_MISSING').length,2);
});
test('unit references within a room type emit a single new opportunity and deduplicate',()=>{
 let s=emptyHistory('xior-naritaweg'),n=0;
 const observe=(id,status='available')=>{const at=new Date(++n*60000).toISOString();const l=SITES['xior-naritaweg'].normalize({sourceId:'29892',name:'Synthetic type',status,rent:'',providerListingId:id},at);s=reduceObservation(s,{provider:'xior-naritaweg',track_catalog:true,observed_at:at,listings:[l]}).state;};
 observe('1');observe('1');observe('2');observe('1');
 assert.equal(s.events.filter(e=>e.type==='NEW_LISTING').length,2);
 observe(null,'unavailable');observe('3');
 assert.equal(s.events.filter(e=>e.type==='LISTING_RETURNED').length,1);
 assert.equal(s.events.filter(e=>e.type==='NEW_LISTING').length,2);
});
