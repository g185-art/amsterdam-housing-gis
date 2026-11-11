import {applicationInformation,applicationStatus} from './application-info.js';
import {t,date} from './messages.js';
import {checklist,emptyTarget,limits,loadPreferences,modes,progressStates,resetPreferences,roomOptions,savePreferences,targetIds} from './assistant-state.js';

export function createAssistant({main,esc,link,guidance,storage=()=>globalThis.localStorage}){
 let draft,status,entryRoute=null,expanded=new Set();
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
  if(entry!==entryRoute&&targetIds.includes(entry)&&!Object.hasOwn(draft.targets,entry))draft.targets[entry]=emptyTarget();
  entryRoute=entry;
  const name=id=>catalog.buildings.find(b=>b.building_id===id)?.name??id;
  const moneyField=key=>{
   const [min,max]=limits[key];
   return `<label for="assistant-${key}">${esc(t('assistant_'+key))}<input id="assistant-${key}" name="${key}" type="number" inputmode="decimal" min="${min}" max="${max}" step="0.01" value="${esc(draft[key])}"></label>`;
  };
  main.innerHTML=`<section class="page-heading"><h1>${esc(t('assistantTitle'))}</h1><p>${esc(t('assistantLocal'))}</p></section>
  <form id="assistant-form" class="assistant-form">
   <fieldset><legend>${esc(t('assistantTargets'))}</legend>
   <div class="assistant-targets">${targetIds.map(id=>`<label><input type="checkbox" name="building" value="${id}"${Object.hasOwn(draft.targets,id)?' checked':''}> ${esc(name(id))}</label>`).join('')}</div></fieldset>
   <div class="assistant-preferences">${moneyField('maxRentEur')}${moneyField('maxFeeEur')}
    <label for="assistant-move-in">${esc(t('assistantMoveIn'))}<input id="assistant-move-in" name="moveIn" type="date" min="0001-01-01" max="9999-12-31" value="${esc(draft.moveIn)}"></label>
    <label for="assistant-mode">${esc(t('assistantMode'))}<select id="assistant-mode" name="mode">${select(modeOptions(),draft.mode)}</select></label>
   </div>
   <p class="small">${esc(t('assistantBudgetNote'))}</p><p id="assistant-mode-note" class="small"></p>
   <div id="assistant-cards"></div>
   <div class="assistant-actions"><button class="primary" type="submit">${esc(t('assistantSave'))}</button><button id="assistant-reset" type="button">${esc(t('assistantReset'))}</button></div>
   <p id="assistant-feedback" role="status" aria-live="polite"></p>
  </form>`;
  const form=main.querySelector('#assistant-form'),cards=form.querySelector('#assistant-cards');
  const feedback=()=>{form.querySelector('#assistant-feedback').textContent=status?t('assistantFeedback_'+status):'';};
  const modeNote=()=>{form.querySelector('#assistant-mode-note').textContent=t('assistantNote_'+draft.mode);};
  function renderCards(){
   const ids=targetIds.filter(id=>Object.hasOwn(draft.targets,id));
   cards.innerHTML=ids.length?ids.map(id=>{
    const target=draft.targets[id],info=applicationInformation[id],rooms=roomOptions(catalog,id);
    return `<section class="detail-section assistant-card" data-target="${id}"><h2>${esc(name(id))}</h2>
     <p class="availability">${esc(availability(id))}</p>
     ${rooms.length?`<label for="assistant-room-${id}">${esc(t('assistantRoom'))}<select id="assistant-room-${id}" data-room>${select([['',t('assistantNoRoom')],...rooms.map(r=>[r.id,r.name])],target.roomTypeId??'')}</select></label><p class="small">${esc(t('assistantRoomNote'))}</p>`:''}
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
    if(el.checked)draft.targets[el.value]=emptyTarget();else delete draft.targets[el.value];
    renderCards();
   }else if(card){
    const target=draft.targets[card.dataset.target];
    if(el.hasAttribute('data-item'))target.completed=[...card.querySelectorAll('[data-item]:checked')].map(n=>n.dataset.item);
    if(el.hasAttribute('data-room'))target.roomTypeId=el.value||null;
    if(el.hasAttribute('data-progress'))target.progress=el.value;
   }else if(el.name==='mode'){draft.mode=el.value;modeNote();}
   else if(['maxRentEur','maxFeeEur','moveIn'].includes(el.name))draft[el.name]=el.value;
   if(!['newer','storageError','recovered'].includes(status))status='unsaved';
   feedback();
  });
  form.addEventListener('invalid',()=>{status='invalid';feedback();},true);
  form.onsubmit=e=>{e.preventDefault();status=savePreferences(storage,draft,catalog);feedback();};
  form.querySelector('#assistant-reset').onclick=()=>{
   status=resetPreferences(storage);
   if(status==='reset'){draft=loadPreferences(storage,catalog).value;expanded.clear();render(catalog,entry,availability);main.querySelector('#assistant-reset').focus();}
   else feedback();
  };
  renderCards();modeNote();feedback();
 }
 return {render,leave(){entryRoute=null;},updateAvailability(availability){
  for(const card of main.querySelectorAll('[data-target]'))card.querySelector('.availability').textContent=availability(card.dataset.target);
 }};
}
