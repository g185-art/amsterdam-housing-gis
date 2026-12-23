const $=id=>document.getElementById(id);
const copy={
 en:{languageLabel:'Language',title:'Housing email subscriptions',intro:'No password needed. Verify your email, then select your housing targets.',emailLabel:'Email',verifyButton:'Send verification link',selectTarget:'Select a target',targetLabel:'Target',subscribeButton:'Subscribe',subscriptionsTitle:'Your subscriptions',forgetButton:'End this management session',queue:'Earlier subscriptions are dispatched first for each target. Inbox arrival order is not guaranteed. Disabling preserves your place; unsubscribing and subscribing again puts you at the end.',disclaimer:'An alert does not reserve a room.',verificationDisabled:'Email verification is currently unavailable. You can still browse housing information.',verificationReady:'Enter your email and select targets to request verification.',verificationRequested:'Verification requested. Check your inbox and open the link.',verified:'Email verified. Manage your subscriptions below.',enabled:'Enabled',disabled:'Disabled',enable:'Enable',disable:'Disable',unsubscribe:'Unsubscribe',saved:'Subscription saved.',sessionRemoved:'Session removed from this tab.',unavailable:'Subscription service unavailable. Please try again later.',failed:'Request failed. Your verification link or session may have expired.'},
 'zh-CN':{languageLabel:'语言',title:'住房邮件订阅',intro:'无需密码。验证邮箱后即可选择住房监测目标。',emailLabel:'邮箱',verifyButton:'发送验证链接',selectTarget:'选择目标',targetLabel:'监测目标',subscribeButton:'订阅',subscriptionsTitle:'你的订阅',forgetButton:'结束本次管理会话',queue:'每个目标按订阅时间依次发送提醒，但不保证邮件到达顺序。暂停不会改变排队位置；取消后重新订阅会排到队尾。',disclaimer:'提醒不代表房间已被保留。',verificationDisabled:'邮箱验证目前不可用。你仍可浏览房源信息。',verificationReady:'输入邮箱并选择目标以请求验证。',verificationRequested:'已请求验证，请查看邮箱并打开验证链接。',verified:'邮箱已验证，可在下方管理订阅。',enabled:'已启用',disabled:'已暂停',enable:'启用',disable:'暂停',unsubscribe:'取消订阅',saved:'订阅已保存。',sessionRemoved:'本标签页中的管理会话已清除。',unavailable:'订阅服务暂不可用，请稍后重试。',failed:'请求失败，验证链接或会话可能已过期。'},
 nl:{languageLabel:'Taal',title:'E-mailabonnementen voor woningen',intro:'Geen wachtwoord nodig. Verifieer je e-mail en kies daarna je monitordoelen.',emailLabel:'E-mail',verifyButton:'Verificatielink versturen',selectTarget:'Kies een doel',targetLabel:'Monitordoel',subscribeButton:'Abonneren',subscriptionsTitle:'Je abonnementen',forgetButton:'Beheersessie beëindigen',queue:'Per doel worden eerdere abonnementen eerst verzonden. De aankomstvolgorde in je inbox is niet gegarandeerd. Uitschakelen behoudt je plek; opnieuw abonneren sluit achteraan aan.',disclaimer:'Een melding reserveert geen kamer.',verificationDisabled:'E-mailverificatie is momenteel niet beschikbaar. Je kunt de woninginformatie wel bekijken.',verificationReady:'Vul je e-mail in en kies doelen om verificatie aan te vragen.',verificationRequested:'Verificatie aangevraagd. Controleer je inbox en open de link.',verified:'E-mail geverifieerd. Beheer hieronder je abonnementen.',enabled:'Ingeschakeld',disabled:'Uitgeschakeld',enable:'Inschakelen',disable:'Uitschakelen',unsubscribe:'Afmelden',saved:'Abonnement opgeslagen.',sessionRemoved:'Beheersessie uit dit tabblad verwijderd.',unavailable:'Abonnementsservice niet beschikbaar. Probeer het later opnieuw.',failed:'Verzoek mislukt. De link of sessie is mogelijk verlopen.'}
};
Object.assign(copy.en,{rooms:'Room types · leave empty for all',apply:'Save rooms',disclaimer:'Email delivery depends on monitoring and mail service availability. Check the official site.'});
Object.assign(copy['zh-CN'],{rooms:'房型 · 不选表示全部',apply:'保存房型',disclaimer:'邮件提醒依赖监测和邮件服务，请以官网为准。'});
Object.assign(copy.nl,{rooms:'Kamertypes · leeg betekent alles',apply:'Kamers opslaan',disclaimer:'Meldingen zijn afhankelijk van monitoring en e-mail. Controleer de officiële website.'});
function roomOptions(root,target,selected=[]){
 root.replaceChildren();
 const rooms=new Map(selected.map(id=>[id,id]));
 for(const r of targets.find(t=>t.monitor_id===target)?.rooms||[])rooms.set(r.room_type_id,r.name);
 if(!rooms.size)return;
 const label=document.createElement('legend');label.textContent=t('rooms');root.append(label);
 for(const [id,name] of rooms){
  const line=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';input.value=id;input.checked=selected.includes(id);
  line.append(input,name);root.append(line);
 }
}
const selection=root=>Array.from(root.querySelectorAll('input')).filter(i=>i.checked).map(i=>i.value);
let session=null,targets=[],subscriptions=[],busy=false,verificationEnabled=false,language='en';
try{session=sessionStorage.getItem('housingEmailSession');}catch{}
try{const saved=localStorage.getItem('housingLanguage');if(copy[saved])language=saved;else if(navigator.language==='zh-CN'||navigator.language.startsWith('zh'))language='zh-CN';else if(navigator.language.startsWith('nl'))language='nl';}catch{}
const t=key=>copy[language][key]||copy.en[key]||key;
function translate(){document.documentElement.lang=language;$('language').value=language;for(const element of document.querySelectorAll('[data-i18n]'))element.textContent=t(element.getAttribute('data-i18n'));}
function save(value){session=value;try{if(value)sessionStorage.setItem('housingEmailSession',value);else sessionStorage.removeItem('housingEmailSession');}catch{}}
async function api(path,body={}){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session}`}:{})},body:JSON.stringify(body)});
 let data={};try{data=await response.json();}catch{}
 if(!response.ok)throw Error(data.error==='Verification sending is disabled'?'verificationDisabled':response.status===401?'failed':'unavailable');
 return data;
}
async function action(fn){if(busy)return;busy=true;try{await fn();}catch(error){$('message').textContent=error.message==='verificationDisabled'?t('verificationDisabled'):error.message==='failed'?t('failed'):t('unavailable');}finally{busy=false;}}
function renderSubscriptions(){
 $('subscriptions').replaceChildren(...subscriptions.map(subscription=>{
  const row=document.createElement('li');row.append(`${targets.find(target=>target.monitor_id===subscription.monitor_id)?.name||subscription.monitor_id} — ${t(subscription.enabled?'enabled':'disabled')} `);
  for(const [label,path,extra] of [[subscription.enabled?'disable':'enable','update',{enabled:!subscription.enabled}],['unsubscribe','unsubscribe',{}]]){
   const button=document.createElement('button');button.type='button';button.textContent=t(label);button.disabled=false;
   button.onclick=()=>action(async()=>{await api(`/subscriptions/${path}`,{subscription_id:subscription.subscription_id,...extra});await refresh();});row.append(button);
  }
  const rooms=document.createElement('fieldset');roomOptions(rooms,subscription.monitor_id,subscription.rooms);
  if(rooms.childNodes.length){
   const save=document.createElement('button');save.type='button';save.textContent=t('apply');
   save.onclick=()=>action(async()=>{await api('/subscriptions/update',{subscription_id:subscription.subscription_id,enabled:subscription.enabled,rooms:selection(rooms)});await refresh();});
   row.append(rooms,save);
  }
  return row;
 }));$('management').hidden=false;
}
async function refresh(){const data=await api('/subscriptions/list');subscriptions=data.subscriptions||[];renderSubscriptions();$('target').onchange();}
async function initialize(){
 translate();
 $('language').onchange=()=>{if(copy[$('language').value])language=$('language').value;try{localStorage.setItem('housingLanguage',language);}catch{}translate();const legend=$('rooms').querySelector('legend');if(legend)legend.textContent=t('rooms');if($('message').dataset.key)$('message').textContent=t($('message').dataset.key);if(session)renderSubscriptions();};
 const status=await api('/subscriptions/targets');
 if(status.simulation){
  copy.en.verificationRequested='Simulation only. Open the local verification.txt link.';
  copy['zh-CN'].verificationRequested='仅本地模拟，请打开 verification.txt 中的验证链接。';
  copy.nl.verificationRequested='Lokale simulatie. Open de link in verification.txt.';
 }
 targets=Array.isArray(status.targets)?status.targets:[];verificationEnabled=status.verificationEnabled===true;
 const params=new URLSearchParams(location.hash.slice(1));
 const token=params.get('verify');
 const building=params.get('building');
 if(token){history.replaceState(null,'','/subscriptions');save((await api('/verify',{token})).session);$('message').dataset.key='verified';}
 $('target').replaceChildren(...targets.map(target=>{const option=document.createElement('option');option.value=target.monitor_id;option.disabled=!!target.unavailable;option.textContent=target.name+(target.unavailable?' · '+t('disabled'):'');return option;}));
 const target=targets.find(t=>t.building_id&&t.building_id===building);
 if(target)$('target').value=target.monitor_id;
 if(building&&!target)$('target').selectedIndex=-1;
 $('target').onchange=()=>{
  const chosen=targets.find(t=>t.monitor_id===$('target').value);
  $('subscribe').querySelector('button').disabled=!chosen||!!chosen.unavailable;
  const current=subscriptions.find(s=>s.monitor_id===chosen?.monitor_id);
  $('subscribe').querySelector('button').textContent=t(current?'apply':'subscribeButton');
  roomOptions($('rooms'),$('target').value,current?.rooms);
 };
 $('target').onchange();
 $('verify-request').hidden=!verificationEnabled||!!session;
 if(session){await refresh();$('message').dataset.key='verified';$('message').textContent=t('verified');}
 else{$('message').dataset.key=verificationEnabled?'verificationReady':'verificationDisabled';$('message').textContent=t($('message').dataset.key);}
}
$('verify-request').onsubmit=event=>{event.preventDefault();action(async()=>{await api('/request-verification',{email:new FormData(event.target).get('email'),building_id:new URLSearchParams(location.hash.slice(1)).get('building')});$('message').dataset.key='verificationRequested';$('message').textContent=t('verificationRequested');});};
$('subscribe').onsubmit=event=>{event.preventDefault();action(async()=>{
 const monitor_id=$('target').value,rooms=selection($('rooms'));
 const current=subscriptions.find(s=>s.monitor_id===monitor_id);
 if(current)await api('/subscriptions/update',{subscription_id:current.subscription_id,enabled:current.enabled,rooms});
 else await api('/subscriptions/create',{monitor_id,rooms});
 await refresh();$('message').dataset.key='saved';$('message').textContent=t('saved');});};
$('forget').onclick=()=>{save(null);subscriptions=[];$('management').hidden=true;$('subscriptions').replaceChildren();$('verify-request').hidden=!verificationEnabled;$('message').dataset.key='sessionRemoved';$('message').textContent=t('sessionRemoved');};
initialize().catch(()=>{save(null);$('verify-request').hidden=!verificationEnabled;$('message').dataset.key='unavailable';$('message').textContent=t('unavailable');});
