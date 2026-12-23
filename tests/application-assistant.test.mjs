import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {defaults,emptyTarget,budget,moveInDate,loadPreferences,savePreferences,resetPreferences,roomOptions,storageKey,targetIds,selectedTarget,setTargetSelected} from '../outputs/Amsterdam-Housing-Watch/website/assistant-state.js';

const catalog=JSON.parse(await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url)));
function memory(value=null){
 let entry=value;
 return {storage:()=>({getItem:key=>{assert.equal(key,storageKey);return entry;},setItem:(key,value)=>{assert.equal(key,storageKey);entry=value;},removeItem:key=>{assert.equal(key,storageKey);entry=null;}}),raw:()=>entry};
}

test('versioned preferences round trip for all five targets without retaining extra personal fields',()=>{
 const {storage,raw}=memory(),value=defaults();
 assert.equal(value.mode,'ASSISTED');
 value.maxFeeEur='0';value.maxRentEur='1299.95';value.moveIn='2028-02-29';
 for(const id of targetIds){
  const rooms=roomOptions(catalog,id);
  assert.ok(rooms.length,id);
  value.targets[id]={...emptyTarget(),roomTypeId:rooms[0].id,completed:['documents','refund'],progress:'USER_REPORTED_SUBMITTED',ignoredPrivateField:'discard'};
 }
 assert.equal(Object.keys(value.targets).length,5);
 assert.equal(savePreferences(storage,value,catalog),'saved');
 const reload=loadPreferences(storage,catalog);
 assert.equal(reload.status,null);
 assert.equal(reload.value.maxRentEur,1299.95);
 assert.equal(reload.value.maxFeeEur,0);
 assert.equal(reload.value.moveIn,'2028-02-29');
 assert.deepEqual(reload.value.targets['domain-south-east'].completed,['documents','refund']);
 assert.doesNotMatch(raw(),/ignoredPrivateField|discard/);
 reload.value.targets['domain-south-east'].progress='PREPARING';
 reload.value.moveIn='';
 assert.equal(savePreferences(storage,reload.value,catalog),'saved');
 assert.equal(loadPreferences(storage,catalog).value.targets['domain-south-east'].progress,'PREPARING');
 assert.equal(loadPreferences(storage,catalog).value.moveIn,null);
 assert.equal(resetPreferences(storage),'reset');
 assert.deepEqual(loadPreferences(storage,catalog).value,defaults());
});

test('invalid amounts and dates are rejected and do not overwrite prior preferences',()=>{
 const {storage,raw}=memory(),value=defaults();
 assert.equal(savePreferences(storage,value,catalog),'saved');
 const previous=raw();
 for(const n of ['-1','NaN','1e2','2.222',true,Infinity,20001]){
  assert.equal(budget(n,'maxRentEur'),undefined);
  assert.equal(savePreferences(storage,{...value,maxRentEur:n},catalog),'invalid');
 }
 for(const d of ['2027-02-29','2028-02-30','0000-01-01','July 1','2028-04-01T00:00:00Z'])assert.equal(moveInDate(d),undefined);
 assert.equal(moveInDate(''),null);
 assert.equal(budget(10001,'maxFeeEur'),undefined);
 assert.equal(budget('1200,50','maxRentEur'),1200.5);
 assert.equal(budget('1,200','maxRentEur'),undefined);
 assert.equal(raw(),previous);
});

test('corrupt storage recovers, a future version is preserved, and unavailable storage reports failure',()=>{
 assert.deepEqual(loadPreferences(memory('{').storage,catalog),{value:defaults(),status:'recovered'});
 const {storage,raw}=memory('{"version":2}');
 assert.equal(loadPreferences(storage,catalog).status,'newer');
 assert.equal(savePreferences(storage,defaults(),catalog),'newer');
 assert.equal(raw(),'{"version":2}');
 const unavailable=()=>{throw Error('blocked');};
 assert.equal(loadPreferences(unavailable,catalog).status,'storageError');
 assert.equal(savePreferences(unavailable,defaults(),catalog),'storageError');
 assert.equal(resetPreferences(unavailable),'storageError');
 const old=defaults();
 old.targets['domain-diemen']={...emptyTarget(),roomTypeId:'other:type:unknown'};
 const recovered=loadPreferences(memory(JSON.stringify(old)).storage,catalog);
 assert.equal(recovered.value.targets['domain-diemen'].roomTypeId,null);
 assert.equal(recovered.status,'recovered');
});

test('deselecting, saving and reselecting retains checklist, room and progress',()=>{
 const {storage}=memory(),state=defaults(),id='domain-diemen';
 setTargetSelected(state,id,true);
 Object.assign(state.targets[id],{completed:['documents'],roomTypeId:roomOptions(catalog,id)[0].id,progress:'PREPARING'});
 const progress={...state.targets[id]};
 setTargetSelected(state,id,false);
 assert.equal(selectedTarget(state,id),false);
 assert.equal(savePreferences(storage,state,catalog),'saved');
 const restored=loadPreferences(storage,catalog).value;
 assert.equal(selectedTarget(restored,id),false);
 setTargetSelected(restored,id,true);
 assert.deepEqual(restored.targets[id],progress);
});
