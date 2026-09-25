import {FIELDS,DOCUMENTS,emptyProfile,readiness,profileHints} from './profile-schema.js';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
let loaded=false;
async function send(message){const result=await chrome.runtime.sendMessage(message);if(result?.error)throw new Error(result.error);return result;}
function message(text,bad=false){$('profile-message').textContent=text;$('profile-message').className=bad?'profile-message bad':'profile-message';}
function formValue(){return {values:Object.fromEntries(FIELDS.map(f=>[f.id,$('tenant-'+f.id).value])),documents:Object.fromEntries(DOCUMENTS.map(d=>[d.id,$('doc-'+d.id).checked])),automation:{openOnVacancy:$('auto-open').checked,loginEmailOnVacancy:$('auto-login-email').checked}};}
function status(){const p=formValue(),r=readiness(p);$('profile-progress').textContent=`基础注册资料 ${r.done}/${r.total} 项 · 此进度不代表已经注册或取得租房资格`;$('profile-hints').replaceChildren(...profileHints(p).map(text=>node('p',text)));}
function render(profile){
  const rows=[];
  for(const f of FIELDS){
    const tr=node('tr'),th=node('th');th.scope='row';const label=node('label',f.label+(f.required?' *':''));label.htmlFor='tenant-'+f.id;th.append(label);tr.append(th);
    const cell=node('td'),input=node(f.options?'select':'input');input.id='tenant-'+f.id;input.name=f.id;
    if(f.options)for(const [value,text]of f.options){const option=node('option',text);option.value=value;input.append(option);}
    else {input.type=f.type;input.maxLength=f.max;if(f.placeholder)input.placeholder=f.placeholder;if(f.type==='number'){input.min='0';input.step='0.01';}}
    input.autocomplete='off';input.value=profile.values?.[f.id] || '';input.addEventListener('input',status);cell.append(input);tr.append(cell,node('td',f.domain),node('td',f.campus));
    const copyCell=node('td'),copy=node('button','复制');copy.type='button';copy.className='copy-value';copy.setAttribute('aria-label','复制'+f.label);
    copy.onclick=async()=>{try{let text=input.value;if(f.id==='birthDate' && text){const [y,m,d]=text.split('-');text=`${m}/${d}/${y}`;}await navigator.clipboard.writeText(text);message('已复制 '+f.label+(f.id==='birthDate'?'（官网格式 MM/DD/YYYY）':''));}catch{message('复制失败，请手动选中该字段复制。',true);}};
    copyCell.append(copy);tr.append(copyCell);rows.push(tr);
  }
  const password=node('tr');password.append(node('th','密码 / 验证码'),node('td','在官方页面输入，或使用 Chrome 密码管理器'),node('td','注册需要密码；登录可能需要验证'),node('td','注册需要密码；登录可能需要验证'),node('td','不在此保存'));
  rows.splice(5,0,password);$('tenant-rows').replaceChildren(...rows);
  $('document-rows').replaceChildren(...DOCUMENTS.map(d=>{const tr=node('tr'),checkCell=node('td'),check=node('input');check.type='checkbox';check.id='doc-'+d.id;check.checked=profile.documents?.[d.id]===true;check.setAttribute('aria-label',d.label+'已准备');checkCell.append(check);const name=node('th');name.scope='row';const label=node('label',d.label);label.htmlFor=check.id;name.append(label);tr.append(checkCell,name,node('td',d.domain),node('td',d.campus));return tr;}));
  $('auto-open').checked=profile.automation?.openOnVacancy===true;$('auto-login-email').checked=profile.automation?.loginEmailOnVacancy===true;
  $('profile-saved').textContent=profile.savedAt?'保存于 '+new Date(profile.savedAt).toLocaleString('zh-CN',{hour12:false}):'尚未保存租客资料';
  status();loaded=true;
}
$('tenant-form').onsubmit=async event=>{event.preventDefault();try{const result=await send({type:'save-profile',value:formValue()});render(result);message('资料和放房响应设置已保存到本机。只有你明确启用的响应步骤会自动运行。');}catch(e){message(e.message,true);}};
$('clear-profile').onclick=()=>{
  $('clear-profile-confirm').hidden=false;
};
$('confirm-clear-profile').onclick=async()=>{try{await send({type:'clear-profile'});render(emptyProfile());$('clear-profile-confirm').hidden=true;message('本机租客资料已清除；房源监测继续，自动登录邮箱响应已关闭。');}catch(e){message(e.message,true);}};
$('cancel-clear-profile').onclick=()=>{$('clear-profile-confirm').hidden=true;};
for(const button of document.querySelectorAll('[data-login-site]'))button.onclick=async()=>{
  try{await send({type:'save-profile',value:formValue()});await send({type:'launch-login',site:button.dataset.loginSite});message('已打开官方登录页：程序只会填写并提交该站登录邮箱，密码/验证码由你在官网完成。');}catch(e){message(e.message,true);}
};
for(const button of document.querySelectorAll('[data-register-site]'))button.onclick=()=>send({type:'open-register',site:button.dataset.registerSite}).catch(e=>message(e.message,true));
send({type:'get-profile'}).then(render).catch(e=>message(e.message,true));
