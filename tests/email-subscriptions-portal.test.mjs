import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {DOMParser} from 'linkedom';

const html=await readFile(new URL('../scripts/email-subscriptions-ui.html',import.meta.url),'utf8');
const script=await readFile(new URL('../scripts/email-subscriptions-ui.js',import.meta.url),'utf8');
const mount=async({verificationEnabled,language='en',session=null}={})=>{
 const document=new DOMParser().parseFromString(html,'text/html'),calls=[];
 const context={document,URLSearchParams,location:{hash:'',pathname:'/subscriptions'},history:{replaceState(){}},
  sessionStorage:{getItem(){return session;},setItem(){},removeItem(){}},
  fetch:async(path,options)=>{calls.push(path);return {ok:true,json:async()=>path==='/subscriptions/targets'?{targets:[{monitor_id:'domain',name:'OurDomain South East'}],verificationEnabled}:path==='/subscriptions/list'?{subscriptions:[{subscription_id:'s1',monitor_id:'domain',enabled:true}]}:{}};},
  navigator:{language},addEventListener(){},setTimeout};
 context.globalThis=context;
 vm.runInNewContext(script,context);
 await new Promise(resolve=>setTimeout(resolve,0));
 return {document,calls};
};

test('cloud subscription portal explains disabled verification and prevents a dead-end request form',async()=>{
 const {document,calls}=await mount({verificationEnabled:false});
 assert.ok(calls.includes('/subscriptions/targets'));
 assert.equal(document.getElementById('verify-request').hidden,true);
 assert.match(document.getElementById('message').textContent,/verification.*unavailable/i);
 assert.equal(document.querySelector('select#language')!==null,true);
});

test('cloud subscription portal shows verification form only when the API explicitly enables it',async()=>{
 const {document}=await mount({verificationEnabled:true});
 assert.equal(document.getElementById('verify-request').hidden,false);
 assert.match(document.getElementById('message').textContent,/select targets to request verification/i);
});

test('cloud subscription portal supports English, Simplified Chinese and Dutch',async()=>{
 const {document}=await mount({verificationEnabled:false});
 const language=document.getElementById('language');
 assert.ok(language);
 Object.defineProperty(language,'value',{configurable:true,value:'zh-CN'});language.onchange();
 assert.equal(document.documentElement.lang,'zh-CN');
 assert.match(document.querySelector('h1').textContent,/邮件订阅/);
 Object.defineProperty(language,'value',{configurable:true,value:'nl'});language.onchange();
 assert.equal(document.documentElement.lang,'nl');
 assert.match(document.querySelector('h1').textContent,/E-mailabonnementen/);
});

test('changing language also rerenders an active subscriber management list',async()=>{
 const {document}=await mount({verificationEnabled:false,session:'verified-session'});
 const language=document.getElementById('language');
 assert.match(document.querySelector('#subscriptions li').textContent,/Enabled/);
 Object.defineProperty(language,'value',{configurable:true,value:'nl'});language.onchange();
 assert.match(document.querySelector('#subscriptions li').textContent,/Ingeschakeld/);
 assert.match(document.querySelector('#subscriptions button').textContent,/Uitschakelen/);
});
