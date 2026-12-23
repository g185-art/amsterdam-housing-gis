import {t} from '../i18n/index.js';
const RELAY='http://127.0.0.1:8767';
// Preferences only: identity, verification, matching, FIFO and deduplication remain on the relay.
export function mountEmailAlerts(root=document,{fetchImpl=fetch,storage=globalThis.sessionStorage,location=globalThis.location,history=globalThis.history}={}){
 const $=id=>root.getElementById(id);if(!$('email-alerts'))return;
 let session=null,targets=[],subscriptions=[],busy=false,ready=false,emailConfigured=true,status='emailUnverified';
 try{session=storage.getItem('housingEmailSession');}catch{}
 const save=value=>{session=value;try{if(value)storage.setItem('housingEmailSession',value);else storage.removeItem('housingEmailSession');}catch{}};
 const node=(tag,text)=>{const n=root.createElement(tag);if(text)n.textContent=text;return n;};
 function render(){
  $('email-status').textContent=t(status);$('email-submit').disabled=busy||!ready||!emailConfigured;$('email-retry').disabled=busy;
  $('email-address').disabled=!!session;$('email-address').required=!session;
  $('email-management').hidden=!session;
  const selected=new Set([...$('email-target-options').querySelectorAll('input:checked')].map(n=>n.value));
  $('email-target-options').replaceChildren(...targets.map(target=>{
   const label=node('label'),box=node('input');box.type='checkbox';box.value=target.monitor_id;box.dataset.buildingId=target.building_id||'';box.checked=selected.has(target.monitor_id);box.disabled=busy||!ready;label.append(box,` ${target.name} `);return label;
  }));
  $('email-subscriptions').replaceChildren(...subscriptions.map(s=>{
   const row=node('li',`${targets.find(t=>t.monitor_id===s.monitor_id)?.name||s.monitor_id} · ${t(s.enabled?'enabled':'disabled')} `);
   for(const [key,path,extra] of [[s.enabled?'emailDisable':'emailEnable','update',{enabled:!s.enabled}],['emailUnsubscribe','unsubscribe',{}]]){
    const button=node('button',t(key));button.type='button';button.disabled=busy||!ready;
    button.onclick=()=>action(async()=>{await api(`/subscriptions/${path}`,{subscription_id:s.subscription_id,...extra});await load();});row.append(button);
   }return row;
  }));
 }
 async function api(path,body={}){
  let response;try{response=await fetchImpl(RELAY+path,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});}catch{throw Error('emailUnavailable');}
  if(!response.ok)throw Error('emailRequestFailed');
  try{return await response.json();}catch{throw Error('emailUnavailable');}
 }
 async function load(){
  const result=await api('/subscriptions/targets');targets=result.targets;emailConfigured=result.emailConfigured!==false;ready=true;
  if(!emailConfigured){status='notConfigured';return;}
  if(session){try{subscriptions=(await api('/subscriptions/list')).subscriptions;status='emailVerified';}catch(e){if(e.message==='emailRequestFailed'){save(null);subscriptions=[];}throw e;}}
  else status='emailUnverified';
 }
 async function action(fn){if(busy)return;busy=true;render();try{await fn();}catch(e){status=e.message==='emailRequestFailed'||e.message==='emailChoose'?e.message:'emailUnavailable';if(status==='emailUnavailable')ready=false;}finally{busy=false;render();}}
 $('email-subscribe').onsubmit=e=>{e.preventDefault();const ids=[...$('email-target-options').querySelectorAll('input:checked')].map(n=>n.value);return action(async()=>{
  if(!ids.length)throw Error('emailChoose');
  if(session){for(const monitor_id of ids)await api('/subscriptions/create',{monitor_id});await load();}
  else{await api('/request-verification',{email:$('email-address').value,monitor_ids:ids});status='emailPending';}
 });};
 $('email-forget').onclick=()=>{save(null);subscriptions=[];status='emailUnverified';render();};
 $('email-retry').onclick=()=>action(load);
 globalThis.addEventListener?.('languagechange',render);
 const initialized=action(async()=>{
  const token=new URLSearchParams(location.hash.slice(1)).get('verify');
  if(token){history.replaceState(null,'',location.pathname+'#alerts');save(null);save((await api('/verify',{token})).session);}
  await load();
 });
 return {initialized};
}
// Opening the options page on installation must not probe a local mail relay.
if(typeof document!=='undefined'){
 const connect=document.getElementById('email-connect');
 function activate(){
  if(!connect||connect.hidden)return;
  connect.hidden=true;
  document.getElementById('email-form').hidden=false;
  mountEmailAlerts();
 }
 if(connect){
  connect.onclick=activate;
  if(new URLSearchParams(location.hash.slice(1)).has('verify'))activate();
 }
}
