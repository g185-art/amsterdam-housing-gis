import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DOMParser} from 'linkedom';
import {mountEmailAlerts} from '../outputs/Amsterdam-Housing-Watch/notifications/subscriptions-ui.js';
const html=await readFile(new URL('../outputs/Amsterdam-Housing-Watch/dashboard.html',import.meta.url),'utf8');
const create=()=>new DOMParser().parseFromString(html,'text/html');
const target={monitor_id:'domain',building_id:'od-amsterdam-south-east',name:'OurDomain South East'};
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
test('main Alerts integrates preferences and gracefully isolates an unavailable relay',async()=>{
 const doc=create();assert.ok(doc.querySelector('nav a[href="dashboard.html#alerts"]'));assert.ok(doc.querySelector('#alerts #email-alerts'));
 const app=mountEmailAlerts(doc,{fetchImpl:async()=>{throw Error('offline');},storage:storage(),location:{hash:''}});
 await app.initialized;
 assert.match(doc.getElementById('email-status').textContent,/unavailable/i);
 assert.equal(doc.getElementById('email-submit').disabled,true);
 assert.ok(doc.getElementById('cards'));assert.ok(doc.getElementById('start'));
});
test('verification returns to main website and management calls existing APIs with canonical IDs',async()=>{
 const doc=create(),calls=[],session=storage();let path,rows=[{subscription_id:'s1',monitor_id:'domain',enabled:true}];
 const fetchImpl=async(url,options)=>{
  const endpoint=new URL(url).pathname;calls.push({endpoint,...JSON.parse(options.body)});
  if(endpoint==='/verify')return {ok:true,json:async()=>({session:'test-session'})};
  assert.equal(options.headers.Authorization,'Bearer test-session');
  if(endpoint==='/subscriptions/update')rows[0].enabled=false;
  if(endpoint==='/subscriptions/unsubscribe')rows=[];
  return {ok:true,json:async()=>({targets:[target],subscriptions:rows})};
 };
 const app=mountEmailAlerts(doc,{fetchImpl,storage:session,location:{hash:'#verify=proof',pathname:'/dashboard.html'},history:{replaceState:(a,b,p)=>path=p}});
 await app.initialized;assert.equal(path,'/dashboard.html#alerts');assert.match(doc.getElementById('email-status').textContent,/verified/i);
 assert.equal(doc.querySelector('#email-target-options input').value,'domain');
 assert.equal(doc.querySelector('#email-target-options input').dataset.buildingId,target.building_id);
 await doc.querySelector('#email-subscriptions button').onclick();assert.ok(calls.some(c=>c.endpoint==='/subscriptions/update'&&c.subscription_id==='s1'&&c.enabled===false));
 await doc.querySelectorAll('#email-subscriptions button')[1].onclick();assert.ok(calls.some(c=>c.endpoint==='/subscriptions/unsubscribe'));
 assert.equal(doc.querySelectorAll('#email-subscriptions li').length,0);
});
test('unverified website form sends selected target preferences to backend without creating subscriptions',async()=>{
 const doc=create(),calls=[];
 const app=mountEmailAlerts(doc,{storage:storage(),location:{hash:''},fetchImpl:async(url,options)=>{
  calls.push({path:new URL(url).pathname,body:JSON.parse(options.body)});return {ok:true,json:async()=>({targets:[target]})};
 }});
 await app.initialized;doc.getElementById('email-address').value='user@example.invalid';
 doc.querySelector('#email-target-options input').setAttribute('checked','');
 await doc.getElementById('email-subscribe').onsubmit({preventDefault(){}});
 const request=calls.find(c=>c.path==='/request-verification');assert.deepEqual(request.body,{email:'user@example.invalid',monitor_ids:['domain']});
 assert.equal(calls.some(c=>c.path==='/subscriptions/create'),false);
 assert.match(doc.getElementById('email-status').textContent,/inbox/i);
});
