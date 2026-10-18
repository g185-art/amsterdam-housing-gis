/* Independent, read-only evidence pass over official page DOMs.
 * It never clicks, fetches a second copy, solves challenges, or submits forms. */
(function(root){
 'use strict';
 const xiorRuns=new WeakMap();
 const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
 const visible=node=>!!node&&!node.hidden&&node.getAttribute('aria-hidden')!=='true'&&!/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute('style')||'');
 const challenge=doc=>/just a moment|access denied|verify you are human|security verification/i.test(doc.title||'')||/checking your browser|verify you are human/i.test(clean(doc.body?.textContent).slice(0,4000));
 function actionState(cell,boundary){
  const controls=Array.from(cell?.querySelectorAll('button,a,input[type=button],input[type=submit]')||[]).filter(node=>visible(node)&&!node.disabled&&node.getAttribute('aria-disabled')!=='true');
  const labels=controls.map(node=>clean(node.textContent||node.value)).filter(Boolean),all=clean(cell?.textContent);
  const positive=controls.some(node=>/^(?:apply now|select (?:an? )?(?:unit|apartment)|view (?:available )?(?:units|apartments)|available now|check availability(?: [1-9]\d*)?|\d+\s+(?:units?|apartments?) available)$/i.test(clean(node.textContent||node.value)));
  const negative=/(?:get notified|notify me|contact for availability|no (?:units?|apartments?) available|not available|unavailable|sold out|fully booked|waiting list|waitlist)/i.test(all)||controls.some(node=>/^(?:get notified|notify me|not available|unavailable|sold out|fully booked)$/i.test(clean(node.textContent||node.value)));
  return {status:positive&&negative?'unknown':positive?'available':negative?'unavailable':'unknown',evidence:labels.join(' | ')||all.slice(0,220)};
 }
 function roomTypePage(doc,site){
  if(challenge(doc))return {status:'verification',records:[],complete:false};
  if(site==='student-experience'){
   const cards=Array.from(doc.querySelectorAll('a.studio[href*="/studio-types/"]')).filter(card=>clean(card.querySelector('.studio-title-location')?.textContent)==='Amsterdam Minervahaven');
   if(!cards.length)return {status:'unrecognized',records:[],complete:false};
   const records=cards.map(card=>{const url=new URL(card.getAttribute('href'),location.href),type=url.pathname.match(/^\/studio-types\/(\d+)$/)?.[1],term=url.searchParams.get('academicTermId'),action=clean(card.querySelector('.button')?.textContent),body=clean(card.textContent),negative=/fully booked|sold out|no studios available/i.test(body),positive=action==='I want this studio';return {roomTypeId:type||null,sourceId:type&&term?type+'_'+term:null,name:clean(card.querySelector('.studio-title-type')?.textContent),status:positive&&!negative?'available':negative&&!positive?'unavailable':'unknown',monitoringLevel:'advertisement',evidence:action||body.slice(0,180),unitIds:[]};});
   return {status:'ok',records,complete:true};
  }
  const container=doc.getElementById('floorPlanDataContainer');
  if(!container)return {status:'unrecognized',records:[],complete:false};
  const records=[];
  const rows=Array.from(doc.querySelectorAll('#divFPRows > tr'));
  if(rows.length){for(const row of rows){const sourceId=row.querySelector('[id^="FP_Image_"]')?.id.replace('FP_Image_','')||null,name=clean(row.querySelector('[data-label="Floor Plan"]')?.textContent),cell=row.querySelector('[data-label="Availability"]');if(!sourceId||!name)return {status:'unrecognized',records,complete:false};records.push({sourceId,roomTypeId:sourceId,name,...actionState(cell,row),monitoringLevel:'room-type',unitIds:[]});}}
  else for(const card of container.querySelectorAll('[id^="FP_Detail_"]')){const sourceId=card.id.replace('FP_Detail_',''),heading=card.querySelector('[data-selenium-id="FloorPlanName"]'),name=clean(Array.from(heading?.childNodes||[]).filter(node=>node.nodeType===3).map(node=>node.textContent).join(' '))||clean(heading?.textContent),cell=card.querySelector('[data-selenium-id^="Apply_"]');if(!sourceId||!name)return {status:'unrecognized',records,complete:false};records.push({sourceId,roomTypeId:sourceId,name,...actionState(cell,card),monitoringLevel:'room-type',unitIds:[]});}
  return records.length?{status:'ok',records,complete:true}:{status:'unrecognized',records:[],complete:false};
 }
 function inspectRentCafeUnits(doc,roomTypeId){
  const table=doc.querySelector(`table.availableUnits[id="divFPH_${CSS.escape(String(roomTypeId))}"]`);
  if(!table)return {roomTypeId:String(roomTypeId),complete:false,unitIds:[],status:'unverified',evidence:'Official unit table was not present'};
  const unitIds=[],seen=new Set();let valid=true;
  for(const row of table.querySelectorAll('tr.AvailUnitRow')){
   const id=row.id.match(/^unitrow_(\d+)$/)?.[1],button=row.querySelector('.UnitSelect');
   if(!id||!button||button.disabled||seen.has(id)){valid=false;continue;}
   seen.add(id);unitIds.push(id);
  }
  return {roomTypeId:String(roomTypeId),complete:valid,unitIds,status:valid?(unitIds.length?'available':'unavailable'):'unverified',evidence:valid?`${unitIds.length} selectable official unit row(s)`:'Unit rows were incomplete or duplicated'};
 }
 function recordXior(doc,roomTypeId){
  const runs=xiorRuns.get(doc)||[],form=doc.querySelector('#yardi-modal-form'),selected=form?.querySelector('input[name="room_type"]:checked'),id=String(selected?.getAttribute('data-room-id')||roomTypeId||''),card=selected?.closest('label'),name=clean(card?.querySelector('.modal-room-name')?.textContent),badge=clean(card?.querySelector('.modal-room-unavailable-badge')?.textContent),step=form?.querySelector('[data-step="2"]'),loaded=visible(step)&&(step.getAttribute('style')?.includes('display')||step.classList.contains('modal-step--active'));
  const unitIds=[];let valid=true;
  if(loaded&&!selected?.disabled)for(const control of form.querySelectorAll('input[name="selected_room"][data-apply-url]')){
   const rid=control.getAttribute('data-room-id');if(rid&&rid!==id)continue;
   try{const url=new URL(control.getAttribute('data-apply-url'));const native=url.searchParams.get('UnitID');if(url.protocol==='https:'&&!control.disabled&&/^\d+$/.test(native||''))unitIds.push(native);else valid=false;}catch{valid=false;}
  }
  const unavailable=!!selected?.disabled&&badge==='Not available';
  const status=unavailable?'unavailable':unitIds.length&&valid?'available':'unknown';
  const observation={roomTypeId:id||null,name,status,monitoringLevel:'unit',unitIds:[...new Set(unitIds)],complete:unavailable||loaded&&valid,evidence:unavailable?'Official room type marked Not available':unitIds.length?`${unitIds.length} selectable official unit link(s)`:'Official unit selection not confirmed'};
  const key=observation.roomTypeId+'|'+observation.status+'|'+observation.unitIds.join(',');
  if(!runs.some(item=>item.key===key))runs.push({...observation,key});xiorRuns.set(doc,runs);return observation;
 }
 function inspect(doc,site,result){
  const page=site.startsWith('xior-')?{status:challenge(doc)?'verification':'ok',complete:false,records:[...(xiorRuns.get(doc)||[])].map(({key,...item})=>item)}:roomTypePage(doc,site);
  return {version:1,observedAt:new Date().toISOString(),method:'independent-read-only-dom-pass',page,units:result?.unitEvidence||[]};
 }
 root.HousingSourceEvidence={inspect,inspectRentCafeUnits,recordXior};
})(globalThis);
