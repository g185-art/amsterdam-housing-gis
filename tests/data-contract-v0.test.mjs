import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {CONTRACT_VERSION,CONTRACT_STATUS,ENTITIES,MONITOR_TRUST_STATES,roomTypeIdV0,validateV0,validateCurrentAvailabilityV0} from '../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js';
import {EVENT_TYPES} from '../outputs/Amsterdam-Housing-Watch/history/events.js';
import {providers} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
const examples=JSON.parse(await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.examples.json',import.meta.url),'utf8'));
const doc=await fs.readFile(new URL('../docs/data-contract-v0.md',import.meta.url),'utf8');

test('V0 defines exactly five entities, four trust states, and is a frozen single-stream interface',()=>{
 assert.equal(CONTRACT_VERSION,'0');assert.equal(CONTRACT_STATUS,'frozen');
 assert.deepEqual(Object.keys(ENTITIES),['Building','RoomType','MonitorStatus','Listing','HistoryEvent']);
 assert.deepEqual(MONITOR_TRUST_STATES,['VERIFIED','EXPERIMENTAL','ERROR','OFFLINE']);
 assert.deepEqual(ENTITIES.HistoryEvent.type.enum,Object.values(EVENT_TYPES));
 for(const [entity,fields] of Object.entries(ENTITIES)){
  assert.equal(validateV0(entity,examples[entity]),examples[entity]);
  for(const [name,field] of Object.entries(fields)){
   assert.ok(field.source&&field.description);assert.equal(typeof field.nullable,'boolean');
   assert.ok(doc.includes('`'+name+'`'),entity+'.'+name+' missing documentation');
   const missing={...examples[entity]};delete missing[name];if(field.required)assert.throws(()=>validateV0(entity,missing));
   if(!field.nullable)assert.throws(()=>validateV0(entity,{...examples[entity],[name]:null}));
  }
 }
});
test('native room-type identity is building-scoped, stable across rename, and excludes SE term',()=>{
 assert.equal(roomTypeIdV0('b','001','A'),roomTypeIdV0('b','001','Renamed'));
 assert.notEqual(roomTypeIdV0('b','001','A'),roomTypeIdV0('other','001','A'));
 assert.equal(roomTypeIdV0('b',null,'  My  Room  '),'b:room-type:name:my%20room');
 assert.notEqual(roomTypeIdV0('b',null,'A'),roomTypeIdV0('b',null,'B'));
 assert.throws(()=>roomTypeIdV0('b',null,''));
 const plan={name:'Essential',status:'unknown',rent:'',roomTypeId:'7',sourceId:'7_10',academicTermId:'10'};
 const first=providers['student-experience'].normalize(plan,'2026-09-26T00:00:00Z');
 const second=providers['student-experience'].normalize({...plan,sourceId:'7_11',academicTermId:'11'},'2026-09-26T00:01:00Z');
 assert.notEqual(first.listing_id,second.listing_id);
 assert.equal(roomTypeIdV0(first.building_id,first.room_type_id,first.room_type),roomTypeIdV0(second.building_id,second.room_type_id,second.room_type));
});
test('unknown values remain null and floorplans cannot acquire physical unit identities',()=>{
 const l=examples.Listing;
 assert.equal(validateV0('Listing',l).rent,null);
 assert.throws(()=>validateV0('Listing',{...l,unit_id:'invented'}));
 assert.throws(()=>validateV0('Listing',{...l,entity_type:'unit'}));
 assert.throws(()=>validateV0('Listing',{...l,rent:''}));
 assert.throws(()=>validateV0('Listing',{...l,availability_status:'UNKNOWN'}));
 assert.throws(()=>validateV0('Listing',{...l,current_available:true,observation_fresh:true}));
 assert.throws(()=>validateV0('Listing',{...l,available_date:'2026-02-30'}));
 assert.throws(()=>validateV0('Listing',{...l,rent_min:900,rent_max:800}));
 assert.equal(validateV0('Listing',{...l,optional_future_field:'safe'}).optional_future_field,'safe');
});
test('coordinate pair validation preserves WGS84 field semantics',()=>{
 assert.throws(()=>validateV0('Building',{...examples.Building,latitude:52}));
 assert.throws(()=>validateV0('Building',{...examples.Building,latitude:91,longitude:4}));
 assert.equal(validateV0('Building',{...examples.Building,latitude:-52,longitude:-4}).longitude,-4);
 assert.match(doc,/\[longitude, latitude\]/);
});
test('trust is not availability and experimental observations cannot assert trusted current availability',()=>{
 const l={...examples.Listing,availability_status:'available',observation_fresh:true,current_available:true};
 for(const status of ['OFFLINE','EXPERIMENTAL','ERROR'])assert.throws(()=>validateCurrentAvailabilityV0(l,{...examples.MonitorStatus,status}));
 assert.equal(validateCurrentAvailabilityV0(l,{...examples.MonitorStatus,status:'VERIFIED',last_checked:l.observed_at,last_success:l.observed_at}),l);
 assert.throws(()=>validateV0('MonitorStatus',{...examples.MonitorStatus,status:'healthy'}));
 assert.throws(()=>validateCurrentAvailabilityV0(l,{...examples.MonitorStatus,status:'VERIFIED',monitor_id:'domain-diemen'}));
});
test('history identity retains stream-local IDs and missing historical source stays null',()=>{
 assert.equal(validateV0('HistoryEvent',examples.HistoryEvent).source_url,null);
 assert.throws(()=>validateV0('HistoryEvent',{...examples.HistoryEvent,event_id:'domain:2'}));
 assert.throws(()=>validateV0('HistoryEvent',{...examples.HistoryEvent,sequence:0}));
 assert.throws(()=>validateV0('HistoryEvent',{...examples.HistoryEvent,observed_at:'yesterday'}));
 assert.throws(()=>validateV0('HistoryEvent',{...examples.HistoryEvent,source_url:'https://user:password@example.com'}));
});
test('documented five-target identity mapping is grounded in canonical registry',()=>{
 const active=Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported);
 assert.equal(active.length,5);
 for(const t of active){assert.ok(doc.includes(t.id));assert.ok(doc.includes(t.building_id));assert.ok(doc.includes(t.provider));}
 assert.equal(TARGETS['xior-karspeldreef'].status,'experimental');
 assert.equal(TARGETS.campus.active,false);
});

test('event payload variants reject unknown/removal and duplicate price changes',()=>{
 const e=examples.HistoryEvent;
 assert.throws(()=>validateV0('HistoryEvent',{...e,type:'LISTING_REMOVED',before:'unknown',after:'unavailable'}));
 const price={rent:498,rent_min:498,rent_max:498,service_cost:null};
 assert.throws(()=>validateV0('HistoryEvent',{...e,type:'PRICE_CHANGED',before:price,after:price}));
 validateV0('HistoryEvent',{...e,type:'PRICE_CHANGED',before:price,after:{...price,rent:500}});
 validateV0('HistoryEvent',{...e,before:{provider_listing_id:null},after:{provider_listing_id:'native-1'}});
 assert.throws(()=>validateV0('MonitorStatus',{...examples.MonitorStatus,status:'VERIFIED'}));
});
