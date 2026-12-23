import {watchMode} from '../model/watch-mode.js';
import {OPTIONS,ACTIVE_SITES} from '../config.js';
import {t} from '../i18n/index.js';
export function issueLabel(code,restriction){
 if(code==='restricted'&&restriction)return t('issue_restricted')+' · '+t('block_'+restriction.stage)+' · HTTP '+restriction.code;
 const key='issue_'+code;
 return t(key)===key?t('degraded'):t(key);
}
export function chooser(container){
 const inputs=[];
 let last;
 for(const [id,target] of Object.entries(OPTIONS)){
  const label=document.createElement('label'),input=document.createElement('input'),hint=document.createElement('small');
  input.type='checkbox';input.value=id;input.name='target';
  label.append(input,document.createTextNode(target.name),hint);
  container.append(label);inputs.push({input,hint,target});
 }
 return {
  ids:()=>inputs.filter(x=>x.input.checked).map(x=>x.input.value),
  update(saved,enabled,rows=[]){
   const selection=saved??(enabled?Object.keys(ACTIVE_SITES):[]);
   const key=JSON.stringify([selection,enabled]);
   for(const {input,hint,target} of inputs){
    if(key!==last)input.checked=selection.includes(input.value);
    input.disabled=enabled;
    const row=rows.find(x=>x.id===input.value);
    const label=t(watchMode(target.building_id));
    hint.textContent=label;
    if(enabled&&row)hint.textContent+=' · '+(row.hints?.length?t('reviewOpening'):row.errorType?issueLabel(row.errorType,row.restriction):row.pageSignal?t(row.pageSignal==='noticeOnly'?'pageOnly':row.pageSignal):row.status==='healthy'?t(input.value.startsWith('xior-')?'experimentShort':'healthy'):row.lastSuccess?t('degraded'):t('popupStarting'));
    if(enabled&&row?.lastSuccess)hint.textContent+=' · '+t('lastSuccess')+' '+new Date(row.lastSuccess).toLocaleString();
   }
   last=key;
  }
 };
}
