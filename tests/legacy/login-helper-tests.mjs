import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
const code=fs.readFileSync('outputs/Amsterdam-Housing-Watch/login-helper.js','utf8');
async function run({existing='',passwordVisible=false,button='Continue',destination='/onlineleasing/rcformsave.ashx',authorized=true}={}){
  const {window,document}=parseHTML(`<html><body><form id="Login" action="${destination}"><input type="text" name="Username" id="Username"><input type="password" id="Password" style="display:${passwordVisible?'block':'none'}"><button type="button" id="SubmitLogin">${button}</button></form></body></html>`);
  for(const element of document.querySelectorAll('*'))element.getClientRects=()=>element.style.display==='none'?[]:[{}];
  const email=document.querySelector('[name="Username"]');email.value=existing;
  const sent=[],timers=[];let clicks=0;
  document.getElementById('SubmitLogin').click=()=>{clicks++;};
  const context=vm.createContext({document,location:{hostname:'southeast-thisisourdomain.securerc.co.uk',href:'https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/guestlogin.aspx',origin:'https://southeast-thisisourdomain.securerc.co.uk'},URL,HTMLInputElement:window.HTMLInputElement,Event:window.Event,getComputedStyle:()=>({visibility:'visible'}),setTimeout:fn=>timers.push(fn),chrome:{runtime:{sendMessage:async message=>{sent.push(message);return message.type==='login-ready'&&authorized?{email:'test@example.com'}:{};}}}});
  vm.runInContext(code,context);await timers[0]();
  return {value:email.value,clicks,sent};
}
let result=await run();assert.equal(result.value,'test@example.com');assert.equal(result.clicks,1);assert.match(result.sent.at(-1).message,/尚未确认登录成功/);
console.log('PASS authorized email continuation only, no claim of successful authentication');
result=await run({authorized:false});assert.equal(result.value,'');assert.equal(result.clicks,0);
result=await run({existing:'different@example.com'});assert.equal(result.value,'different@example.com');assert.equal(result.clicks,0);
result=await run({passwordVisible:true});assert.equal(result.value,'');assert.equal(result.clicks,0);
result=await run({button:'Create my account'});assert.equal(result.clicks,0);
result=await run({destination:'https://example.com/receive'});assert.equal(result.value,'');assert.equal(result.clicks,0);
console.log('PASS no authorization, existing email, password stage, signup control and changed destination all stop');
console.log('All login-helper fixture tests passed. No production login or external transmission performed.');
