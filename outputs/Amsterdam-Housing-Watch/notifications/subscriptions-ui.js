import {t} from '../i18n/index.js';
const RELAY='http://127.0.0.1:8767';
// Preferences only: identity, verification, matching, FIFO and deduplication remain on the relay.
export function mountEmailAlerts(root=document,{fetchImpl=fetch,storage=globalThis.sessionStorage,location=globalThis.location,history=globalThis.history}={}){
 const $=id=>root.getElementById(id);if(!$('email-alerts'))return;
 let session=null,targets=[],subscriptions=[],busy=false,ready=false,emailConfigured=true,status='emailUnverified';
 let whatsappConfigured=false,whatsapp=null,waStatus='whatsappUnverified';
 try{session=storage.getItem('housingEmailSession');}catch{}
 const save=value=>{session=value;try{if(value)storage.setItem('housingEmailSession',value);else storage.removeItem('housingEmailSession');}catch{}};
 const node=(tag,text)=>{const n=root.createElement(tag);if(text)n.textContent=text;return n;};
 function render(){
  $('email-status').textContent=t(status);$('email-submit').disabled=busy||!ready||(!session&&!emailConfigured);$('email-retry').disabled=busy;
  $('email-address').disabled=!!session;$('email-address').required=!session;
  $('email-management').hidden=!session;
  $('alert-channel-options').hidden=!session;
  $('channel-whatsapp').disabled=busy||!ready||!whatsappConfigured||!whatsapp;
  $('channel-email').disabled=busy||!ready||!emailConfigured;
  $('whatsapp-management').hidden=!session;
  $('whatsapp-status').textContent=t(!ready?'emailUnavailable':!whatsappConfigured?'whatsappNotConfigured':!session?'whatsappVerifyEmail':waStatus)+(whatsapp&&whatsappConfigured?` · ${whatsapp.number}`:'');
  $('whatsapp-request').disabled=$('whatsapp-confirm').disabled=busy||!ready||!session||!whatsappConfigured;
  const selected=new Set([...$('email-target-options').querySelectorAll('input:checked')].map(n=>n.value));
  $('email-target-options').replaceChildren(...targets.map(target=>{
   const label=node('label'),box=node('input');box.type='checkbox';box.value=target.monitor_id;box.dataset.buildingId=target.building_id||'';box.checked=selected.has(target.monitor_id);box.disabled=busy||!ready;label.append(box,` ${target.name} `);return label;
  }));
  $('email-subscriptions').replaceChildren(...subscriptions.map(s=>{
   const row=node('li',`${targets.find(t=>t.monitor_id===s.monitor_id)?.name||s.monitor_id} · ${t(s.enabled?'enabled':'disabled')} · Email: ${t(s.email_enabled===false?'disabled':'enabled')} · WhatsApp: ${t(s.whatsapp_enabled?'enabled':'disabled')} `);
   for(const [key,path,extra] of [[s.enabled?'emailDisable':'emailEnable','update',{enabled:!s.enabled}],['emailUnsubscribe','unsubscribe',{}]]){
    const button=node('button',t(key));button.type='button';button.disabled=busy||!ready;
    button.onclick=()=>action(async()=>{await api(`/subscriptions/${path}`,{subscription_id:s.subscription_id,...extra});await load();});row.append(button);
   }
   const apply=node('button',t('channelApply'));apply.type='button';apply.disabled=busy||!ready;
   apply.onclick=()=>action(async()=>{await api('/subscriptions/preferences',{subscription_id:s.subscription_id,...preferences()});await load();});row.append(apply);
   if(s.enabled&&s.whatsapp_enabled){
    const test=node('button',t('whatsappTest'));test.type='button';test.disabled=busy||!ready||!whatsappConfigured;
    test.onclick=()=>action(async()=>{const receipt=await api('/whatsapp/test',{subscription_id:s.subscription_id});waStatus=receipt.accepted?'whatsappTestAccepted':'whatsappTestFailed';},true);row.append(test);
   }
   return row;
  }));
 }
 async function api(path,body={}){
  let response;try{response=await fetchImpl(RELAY+path,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});}catch{throw Error('emailUnavailable');}
  if(!response.ok)throw Error('emailRequestFailed');
  try{return await response.json();}catch{throw Error('emailUnavailable');}
 }
 async function load(){
  const result=await api('/subscriptions/targets');targets=result.targets;emailConfigured=result.emailConfigured!==false;whatsappConfigured=result.whatsappConfigured===true;ready=true;
  if(session){try{const data=await api('/subscriptions/list');subscriptions=data.subscriptions;whatsapp=data.whatsapp||null;waStatus=whatsapp?'whatsappVerified':'whatsappUnverified';status='emailVerified';}catch(e){if(e.message==='emailRequestFailed'){save(null);subscriptions=[];}throw e;}}
  else status=emailConfigured?'emailUnverified':'notConfigured';
 }
 function preferences(){
  const email_enabled=$('channel-email').checked!==false,whatsapp_enabled=$('channel-whatsapp').checked===true;
  if(!email_enabled&&!whatsapp_enabled)throw Error('channelChoose');
  if(whatsapp_enabled&&(!whatsapp||!$('whatsapp-consent').checked))throw Error('whatsappConsentRequired');
  return {email_enabled,whatsapp_enabled,...(whatsapp_enabled?{whatsapp_number:whatsapp.number,whatsapp_consent:true}:{})};
 }
 async function action(fn,isWhatsApp=false){if(busy)return;busy=true;render();try{await fn();}catch(e){if(isWhatsApp)waStatus='whatsappRequestFailed';else{status=['emailRequestFailed','emailChoose','channelChoose','whatsappConsentRequired'].includes(e.message)?e.message:'emailUnavailable';if(status==='emailUnavailable')ready=false;}}finally{busy=false;render();}}
 $('email-subscribe').onsubmit=e=>{e.preventDefault();const ids=[...$('email-target-options').querySelectorAll('input:checked')].map(n=>n.value);return action(async()=>{
  if(!ids.length)throw Error('emailChoose');
  if(session){const channels=preferences();for(const monitor_id of ids)await api('/subscriptions/create',{monitor_id,preferences:channels});await load();}
  else{await api('/request-verification',{email:$('email-address').value,monitor_ids:ids});status='emailPending';}
 });};
 $('email-forget').onclick=()=>{save(null);subscriptions=[];whatsapp=null;$('whatsapp-number').value='';$('whatsapp-code').value='';$('whatsapp-consent').checked=false;$('channel-whatsapp').checked=false;status='emailUnverified';render();};
 $('whatsapp-request').onclick=()=>action(async()=>{await api('/whatsapp/request-verification',{number:$('whatsapp-number').value,consent:$('whatsapp-consent').checked===true});waStatus='whatsappPending';},true);
 $('whatsapp-confirm').onclick=()=>action(async()=>{await api('/whatsapp/verify',{number:$('whatsapp-number').value,code:$('whatsapp-code').value});$('whatsapp-code').value='';await load();},true);
 $('email-retry').onclick=()=>action(load);
 globalThis.addEventListener?.('languagechange',render);
 const initialized=action(async()=>{
  const token=new URLSearchParams(location.hash.slice(1)).get('verify');
  if(token){history.replaceState(null,'',location.pathname+'#alerts');save(null);save((await api('/verify',{token})).session);}
  await load();
 });
 return {initialized};
}
if(typeof document!=='undefined')mountEmailAlerts();
