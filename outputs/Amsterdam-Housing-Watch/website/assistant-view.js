import {applicationInformation,applicationStatus} from './application-info.js';
import {t,date} from './messages.js';
import {checklist,loadPreferences,modes,progressStates,resetPreferences,roomOptions,savePreferences,selectedTarget,setTargetSelected,targetIds} from './assistant-state.js';

export function createAssistant({main,esc,link,guidance,storage=()=>globalThis.localStorage}){
 let draft,status,entryRoute=null,expanded=new Set(),dirty=false;
 const warnUnload=event=>{event.preventDefault();event.returnValue=true;};
 function setDirty(value){
  if(value===dirty)return;
  dirty=value;
  if(value)window.addEventListener('beforeunload',warnUnload);
  else window.removeEventListener('beforeunload',warnUnload);
 }
 const select=(options,value)=>options.map(([id,label])=>`<option value="${esc(id)}"${id===value?' selected':''}>${esc(label)}</option>`).join('');
 const modeOptions=()=>modes.map(m=>[m,t('assistantMode_'+m)]);
 const labels=(id,field)=>field?applicationInformation[id][field]:null;
 function fieldEvidence(id,key){
  const info=applicationInformation[id],item=labels(id,key);
  if(!item)return '';
  const state=applicationStatus(item);
  return `<p class="small">${esc(t('applicationStatus_'+state))}${item.checked?' · '+esc(t('applicationChecked',{date:date(item.checked)})):''} · ${item.sources.length?item.sources.map((url,i)=>link(url,t('applicationEvidence',{number:i+1}))).join(' · '):link(info.website.url,t('official'))}</p>`;
 }
 function render(catalog,entry,availability){
  if(!draft)({value:draft,status}=loadPreferences(storage,catalog));
  if(entry!==entryRoute&&targetIds.includes(entry)&&!selectedTarget(draft,entry)){setTargetSelected(draft,entry,true);setDirty(true);}
  entryRoute=entry;
  const name=id=>catalog.buildings.find(b=>b.building_id===id)?.name??id;
  const moneyField=key=>{
   return `<label for="assistant-${key}">${esc(t('assistant_'+key))}<input id="assistant-${key}" name="${key}" type="text" inputmode="decimal" maxlength="16" aria-describedby="assistant-budget-note" value="${esc(draft[key])}"></label>`;
  };
  main.innerHTML=`<section class="page-heading"><h1>${esc(t('assistantTitle'))}</h1><p>${esc(t('assistantLocal'))}</p></section>
  <p class="steps">${esc(t('prepareSteps'))}</p><form id="assistant-form" class="assistant-form">
   <fieldset><legend>${esc(t('assistantTargets'))}</legend>
   <div class="assistant-targets">${targetIds.map(id=>`<label><input type="checkbox" name="building" value="${id}"${selectedTarget(draft,id)?' checked':''}> <span>${esc(name(id))}${draft.targets[id]?.paused?` <small>(${esc(t('assistantPaused'))})</small>`:''}</span></label>`).join('')}</div></fieldset>
   <div class="assistant-preferences">${moneyField('maxRentEur')}${moneyField('maxFeeEur')}
    <label for="assistant-move-in">${esc(t('assistantMoveIn'))}<input id="assistant-move-in" name="moveIn" type="date" min="0001-01-01" max="9999-12-31" value="${esc(draft.moveIn)}"></label>
    <label for="assistant-mode">${esc(t('assistantMode'))}<select id="assistant-mode" name="mode">${select(modeOptions(),draft.mode)}</select></label>
   </div>
   <p id="assistant-budget-note" class="small">${esc(t('assistantBudgetNote'))}</p>
   <p class="small">${esc(t('assistantDraftNote'))}</p><p id="assistant-mode-note" class="small"></p>
   <div id="assistant-cards"></div>
   <div class="assistant-actions"><button class="primary" type="submit">${esc(t('assistantSave'))}</button><button id="assistant-reset" type="button">${esc(t('assistantReset'))}</button></div>
   <fieldset id="assistant-reset-confirm" hidden><legend>${esc(t('assistantResetQuestion'))}</legend>
    <div class="assistant-actions"><button type="button" id="assistant-reset-apply">${esc(t('assistantResetConfirm'))}</button><button type="button" id="assistant-reset-cancel">${esc(t('assistantResetCancel'))}</button></div>
   </fieldset>
   <p id="assistant-feedback" role="status" aria-live="polite"></p>
  </form>`;
  const form=main.querySelector('#assistant-form'),cards=form.querySelector('#assistant-cards');
  const feedback=()=>{form.querySelector('#assistant-feedback').textContent=status&&status!=='unsaved'?t('assistantFeedback_'+status):dirty?t('assistantFeedback_unsaved'):'';};
  const modeNote=()=>{form.querySelector('#assistant-mode-note').textContent=t('assistantNote_'+draft.mode);};
  function renderCards(){
   const ids=targetIds.filter(id=>selectedTarget(draft,id));
   cards.innerHTML=ids.length?ids.map(id=>{
    const target=draft.targets[id],info=applicationInformation[id],rooms=roomOptions(catalog,id);
    return `<section class="detail-section assistant-card" data-target="${id}"><h2>${esc(name(id))}</h2>
     <p class="availability">${esc(availability(id))}</p>
     ${rooms.length?`<label for="assistant-room-${id}">${esc(t('assistantRoom'))}<select id="assistant-room-${id}" data-room>${select([['',t('assistantNoRoom')],...rooms.map(r=>[r.id,r.name])],target.roomTypeId??'')}</select></label><p class="small">${esc(t('assistantRoomNote'))}</p>`:''}
     <div class="task-progress"><progress aria-label="${esc(t('assistantChecklist'))}" max="${Object.keys(checklist).length}" value="${target.completed.length}"></progress><span>${esc(t('progressCount',{count:target.completed.length,total:Object.keys(checklist).length}))}</span></div>
     <fieldset><legend>${esc(t('assistantChecklist'))}</legend><p class="small">${esc(t('assistantChecklistNote'))}</p>
     ${Object.entries(checklist).map(([key,field])=>`<div class="assistant-item"><label><input type="checkbox" data-item="${key}"${target.completed.includes(key)?' checked':''}> ${esc(t('assistantItem_'+key))}</label>${fieldEvidence(id,field)}</div>`).join('')}</fieldset>
     <label for="assistant-progress-${id}">${esc(t('assistantProgress'))}<select id="assistant-progress-${id}" data-progress>${select(progressStates.map(s=>[s,t('assistantProgress_'+s)]),target.progress)}</select></label>
     <p class="small">${esc(t('assistantProgressNote'))}</p>
     <details data-guidance${expanded.has(id)?' open':''}><summary>${esc(t('assistantEvidence'))}</summary>${guidance(info,{fallbackSource:true})}</details>
     <p>${link(info.application.url,t('application'),'button primary')}</p></section>`;
   }).join(''):`<p class="empty-state">${esc(t('assistantEmpty'))}</p>`;
   for(const details of cards.querySelectorAll('[data-guidance]'))details.ontoggle=()=>{
    const id=details.closest('[data-target]').dataset.target;
    if(details.open)expanded.add(id);else expanded.delete(id);
   };
  }
  form.addEventListener('input',e=>{
   const el=e.target,card=el.closest('[data-target]');
   if(el.name==='building'){
    setTargetSelected(draft,el.value,el.checked);
    const label=el.closest('label').querySelector('span');
    label.textContent=name(el.value)+(draft.targets[el.value]?.paused?' ('+t('assistantPaused')+')':'');
    renderCards();
   }else if(card){
    const target=draft.targets[card.dataset.target];
    if(el.hasAttribute('data-item')){
     target.completed=[...card.querySelectorAll('[data-item]:checked')].map(n=>n.dataset.item);
     card.querySelector('progress').value=target.completed.length;
     card.querySelector('.task-progress span').textContent=t('progressCount',{count:target.completed.length,total:Object.keys(checklist).length});
    }
    if(el.hasAttribute('data-room'))target.roomTypeId=el.value||null;
    if(el.hasAttribute('data-progress'))target.progress=el.value;
   }else if(el.name==='mode'){draft.mode=el.value;modeNote();}
   else if(['maxRentEur','maxFeeEur','moveIn'].includes(el.name))draft[el.name]=el.value;
   setDirty(true);
   if(!['newer','storageError','recovered'].includes(status))status='unsaved';
   feedback();
  });
  form.addEventListener('invalid',()=>{status='invalid';feedback();},true);
  form.onsubmit=e=>{e.preventDefault();status=savePreferences(storage,draft,catalog);if(status==='saved')setDirty(false);feedback();};
  const resetButton=form.querySelector('#assistant-reset'),confirmReset=form.querySelector('#assistant-reset-confirm');
  const cancelReset=form.querySelector('#assistant-reset-cancel');
  resetButton.onclick=()=>{confirmReset.hidden=false;cancelReset.focus();};
  cancelReset.onclick=()=>{confirmReset.hidden=true;resetButton.focus();};
  form.querySelector('#assistant-reset-apply').onclick=()=>{
   status=resetPreferences(storage);
   if(status==='reset'){setDirty(false);draft=loadPreferences(storage,catalog).value;expanded.clear();render(catalog,entry,availability);main.querySelector('#assistant-reset').focus();}
   else feedback();
  };
  renderCards();modeNote();feedback();
 }
 return {render,leave(){entryRoute=null;},updateAvailability(availability){
  for(const card of main.querySelectorAll('[data-target]'))card.querySelector('.availability').textContent=availability(card.dataset.target);
 }};
}
