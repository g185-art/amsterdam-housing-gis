import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DOMParser} from 'linkedom';
import {mountEmailAlerts} from '../outputs/Amsterdam-Housing-Watch/notifications/subscriptions-ui.js';
const html=await readFile(new URL('../outputs/Amsterdam-Housing-Watch/dashboard.html',import.meta.url),'utf8');
const doc=()=>new DOMParser().parseFromString(html,'text/html');
const target={monitor_id:'domain',building_id:'domain-south-east',name:'OurDomain South East'};
const storage=()=>({getItem:()=> 'verified-session',setItem(){},removeItem(){}});

test('Alerts keeps Email usable when WhatsApp is unconfigured',async()=>{
 const root=doc();const app=mountEmailAlerts(root,{storage:storage(),location:{hash:''},fetchImpl:async()=>({ok:true,json:async()=>({targets:[target],emailConfigured:true,whatsappConfigured:false,subscriptions:[]})})});
 await app.initialized;
 assert.equal(root.getElementById('channel-whatsapp').disabled,true);
 assert.equal(root.getElementById('email-submit').disabled,false);
 assert.equal(root.getElementById('whatsapp-request').disabled,true);
 assert.match(root.getElementById('whatsapp-status').textContent,/not configured/i);
});

test('Alerts verifies phone and persists explicit per-target channel preferences via existing backend',async()=>{
 const root=doc(),calls=[];let proof=null;
 const fetchImpl=async(url,options)=>{
  const path=new URL(url).pathname,body=JSON.parse(options.body);calls.push({path,body});
  assert.equal(options.headers.Authorization,'Bearer verified-session');
  if(path==='/whatsapp/verify')proof={number:'+31612345678',verified_at:'2026-10-15T00:00:00Z'};
  if(path==='/subscriptions/create')return {ok:true,json:async()=>({subscription_id:'s1'})};
  return {ok:true,json:async()=>({targets:[target],emailConfigured:true,whatsappConfigured:true,subscriptions:[],whatsapp:proof})};
 };
 const app=mountEmailAlerts(root,{storage:storage(),location:{hash:''},fetchImpl});await app.initialized;
 root.getElementById('whatsapp-number').value='+31612345678';root.getElementById('whatsapp-consent').checked=true;
 await root.getElementById('whatsapp-request').onclick();
 assert.deepEqual(calls.find(c=>c.path==='/whatsapp/request-verification').body,{number:'+31612345678',consent:true});
 root.getElementById('whatsapp-code').value='123456';await root.getElementById('whatsapp-confirm').onclick();
 assert.match(root.getElementById('whatsapp-status').textContent,/verified/i);
 root.getElementById('channel-email').checked=false;root.getElementById('channel-whatsapp').checked=true;
 root.querySelector('#email-target-options input').setAttribute('checked','');
 await root.getElementById('email-subscribe').onsubmit({preventDefault(){}});
 const creation=calls.find(c=>c.path==='/subscriptions/create');
 assert.deepEqual(creation.body,{monitor_id:'domain',preferences:{email_enabled:false,whatsapp_enabled:true,whatsapp_number:'+31612345678',whatsapp_consent:true}});
});
