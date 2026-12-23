import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {applicationInformation,applicationFields,applicationStatus} from '../outputs/Amsterdam-Housing-Watch/website/application-info.js';

const catalog=JSON.parse(await fs.readFile(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url)));
const hosts={
 'domain-south-east':['www.thisisourdomain.nl'],
 'domain-diemen':['www.thisisourdomain.nl'],
 'se-minervahaven':['studentexperience.com'],
 'xior-karspeldreef':['www.xiorstudenthousing.eu'],
 'xior-naritaweg':['www.xiorstudenthousing.eu']
};
test('application guidance covers exactly five canonical buildings and carries per-field official evidence',()=>{
 assert.deepEqual(Object.keys(applicationInformation).sort(),Object.keys(hosts).sort());
 for(const [id,fields] of Object.entries(applicationInformation)){
  assert.ok(catalog.buildings.some(b=>b.building_id===id&&b.contract_version==='0'),id);
  assert.deepEqual(Object.keys(fields).sort(),[...applicationFields].sort());
  for(const [key,entry] of Object.entries(fields)){
   if(entry.status==='unknown'){
    assert.deepEqual(entry,{status:'unknown',sources:[],checked:null},id+'/'+key);
    continue;
   }
   assert.ok(['verified','review'].includes(entry.status));
   assert.match(entry.checked,/^\d{4}-\d{2}-\d{2}$/);
   assert.equal(new Date(entry.checked).toISOString().slice(0,10),entry.checked);
   assert.ok(entry.sources.length>0);
   for(const value of [...entry.sources,...(entry.url?[entry.url]:[])]){
    const u=new URL(value);
    assert.equal(u.protocol,'https:');
    assert.ok(hosts[id].includes(u.host));
    assert.ok(u.pathname.length>1);
    assert.equal(u.username+u.password,'');
   }
   if(['website','application'].includes(key)) assert.ok(entry.url);
   else for(const lang of ['en','zh-CN','nl']) assert.ok(entry.text[lang].trim().length>10);
  }
 }
});
test('aging cannot upgrade unknown or conflicting evidence',()=>{
 const entries=applicationInformation['domain-diemen'];
 const past=Date.parse('2027-11-11');
 assert.equal(applicationStatus(entries.deposit,past),'stale');
 assert.equal(applicationStatus(entries.allocation,past),'review');
 assert.equal(applicationStatus(entries.charges,past),'unknown');
 assert.equal(applicationStatus(entries.deposit,Date.parse(entries.deposit.checked)),'verified');
});
