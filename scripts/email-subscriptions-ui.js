const $=id=>document.getElementById(id);
let session=sessionStorage.getItem('housingEmailSession');
async function api(path,body={}){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session}`}:{})},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');return data;
}
async function action(fn){try{await fn();}catch(e){$('message').textContent=e.message;}}
async function refresh(){
 const data=await api('/subscriptions/list');$('management').hidden=false;
 $('target').replaceChildren(...data.targets.map(t=>{const option=document.createElement('option');option.value=t.monitor_id;option.textContent=t.name;return option;}));
 $('subscriptions').replaceChildren(...data.subscriptions.map(s=>{
  const row=document.createElement('li');row.append(`${data.targets.find(t=>t.monitor_id===s.monitor_id)?.name||s.monitor_id} — ${s.enabled?'Enabled':'Disabled'} — subscribed ${s.subscribed_at} `);
  for(const [label,path,extra] of [[s.enabled?'Disable':'Enable','update',{enabled:!s.enabled}],['Unsubscribe','unsubscribe',{}]]){
   const button=document.createElement('button');button.type='button';button.textContent=label;
   button.onclick=()=>action(async()=>{await api(`/subscriptions/${path}`,{subscription_id:s.subscription_id,...extra});await refresh();});row.append(button);
  }return row;
 }));
}
$('verify-request').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/request-verification',{email:new FormData(e.target).get('email')});$('message').textContent='Verification requested. Check your inbox and open the link on this computer.';});};
$('subscribe').onsubmit=e=>{e.preventDefault();action(async()=>{await api('/subscriptions/create',{monitor_id:$('target').value});await refresh();$('message').textContent='Subscription saved.';});};
$('forget').onclick=()=>{sessionStorage.removeItem('housingEmailSession');session=null;$('management').hidden=true;$('subscriptions').replaceChildren();$('message').textContent='Session removed from this tab.';};
action(async()=>{
 const token=new URLSearchParams(location.hash.slice(1)).get('verify');
 if(token){history.replaceState(null,'','/subscriptions');session=(await api('/verify',{token})).session;sessionStorage.setItem('housingEmailSession',session);$('message').textContent='Email verified.';}
 if(session)await refresh();
});
