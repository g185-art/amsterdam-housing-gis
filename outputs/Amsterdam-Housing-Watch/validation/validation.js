import {readV0,readValidationSnapshot,runValidationNow} from '../model/v0-client.js';
import {inspectV0} from './model.js';
const $=id=>document.getElementById(id),text=value=>value==null||value===''?'Not verified':String(value);
function cell(value){const td=document.createElement('td');td.textContent=text(value);return td;}
function linkCell(value){const td=document.createElement('td');if(value){const a=document.createElement('a');a.href=value;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Official source';td.append(a);}else td.textContent='Not verified';return td;}
function row(values){const tr=document.createElement('tr');for(const value of values)tr.append(value instanceof Node?value:cell(value));return tr;}
function renderV0(data,snapshot){
 const activeIds=new Set((snapshot?.targets||[]).map(t=>t.monitor_id).filter(Boolean));
 const monitors=data.monitorStatus.filter(m=>activeIds.has(m.monitor_id));
 const buildingIds=new Set(monitors.map(m=>m.building_id));
 const buildings=data.buildings.filter(b=>buildingIds.has(b.building_id));
 const roomTypes=data.roomTypes.filter(room=>buildingIds.has(room.building_id));
 const listings=data.listings.filter(l=>activeIds.has(l.monitor_id));
 const history=data.history.filter(e=>activeIds.has(e.monitor_id));
 $('monitors').replaceChildren(...monitors.map(m=>{const status=cell(m.status);status.className='status '+String(m.status||'').toLowerCase();return row([m.monitor_id,m.provider,status,text(m.last_checked),text(m.last_success),linkCell(m.source_url)]);}));
 $('buildings').replaceChildren(...buildings.map(b=>row([b.name,b.provider,b.building_id,b.address,linkCell(b.source_url)])));
 const buildingNames=new Map(buildings.map(b=>[b.building_id,b.name]));
 const availableRows=[];
 for(const room of roomTypes){
  const candidates=listings.filter(l=>l.room_type_id===room.room_type_id).sort((a,b)=>String(b.observed_at||'').localeCompare(String(a.observed_at||'')));
  const listing=candidates[0],target=(snapshot?.targets||[]).find(t=>t.building_id===room.building_id);
  const site=target&&snapshot?.sites?.[target.monitor_id],plans=Object.values(site?.plans||{});
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const matchedPlans=plans.filter(p=>planMatches(p,room)).sort((a,b)=>(Number(b.checkedAt)||0)-(Number(a.checkedAt)||0));
  const plan=matchedPlans[0]||plans.find(p=>String(p.roomTypeId||p.sourceId||'')===String(room.provider_room_type_id||''))||plans.find(p=>norm(p.roomTypeName||p.name)===norm(room.name));
  const decision=availabilityDecision(site,plans,room,snapshot,listing),aAvailable=decision.a==='available',bAvailable=decision.b==='available';
  // Current available includes positive or suspected signals from either endpoint.
  // Explicitly unavailable types leave this table but remain in verification/history.
  if(!aAvailable&&!bAvailable)continue;
  const availability=decision.label;
  const freshness=snapshot.enabled?'Fresh check · monitoring on':'Recent check · monitoring off';
  availableRows.push(row([`${buildingNames.get(room.building_id)||room.building_id} · ${room.name}`,room.provider,room.identity_basis,availability,freshness,linkCell(plan?.bookingUrl||listing?.source_url||buildings.find(b=>b.building_id===room.building_id)?.source_url)]));
 }
 $('room-types').replaceChildren(...availableRows);
 if(!availableRows.length){const empty=row(['Neither A Monitor nor B official-page checks reported a fresh positive availability signal. Unknown, unavailable, and stale room types remain in Live room-type verification and History.']);empty.firstChild.colSpan=6;$('room-types').append(empty);}
 const scoped={...data,buildings,monitorStatus:monitors,roomTypes,listings,history};
 const issues=inspectV0(scoped);$('integrity').replaceChildren(...(issues.length?issues.map(issue=>{const li=document.createElement('li');li.className='issue';li.textContent=issue;return li;}):[Object.assign(document.createElement('li'),{textContent:'No duplicate IDs or unresolved building / monitor references found.'})]));
 $('connection').textContent=`Connected to active Monitor targets · ${buildings.length} buildings · ${monitors.length} monitors · ${roomTypes.length} room types · ${listings.length} listings · ${history.length} history events`;$('connection').className='notice connected';
}
const norm=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const date=value=>value?new Date(value).toLocaleString(): 'Not checked';
function availabilityDecision(site,plans,type,snapshot,listing=null){
 const result=finding(site,plans,type,snapshot),matched=plans.filter(p=>planMatches(p,type)).sort((a,b)=>(Number(b.checkedAt)||0)-(Number(a.checkedAt)||0));
 const latest=matched[0],window=Math.max(180000,(snapshot?.settings?.interval||60)*2500);
 const checked=Number(latest?.checkedAt||site?.lastChecked||Date.parse(listing?.observed_at)||0),fresh=!!checked&&Date.now()>=checked&&Date.now()-checked<=window&&!site?.paused&&!site?.errorType;
 const age=Date.now()-Date.parse(listing?.observed_at),listingFresh=fresh&&listing?.observation_fresh&&Number.isFinite(age)&&age>=0&&age<=window;
 const a=listingFresh&&listing.current_available?'available':listingFresh&&listing.availability_status==='unavailable'?'unavailable':fresh?latest?.status||'unknown':'unknown';
 const official=sourceRecord(site,type),b=fresh?official?.status||'unknown':'unknown';
 if(a==='available'&&b==='available')return {label:'AVAILABLE',a,b,official,monitor:latest,result};
 if(result.className==='partial'&&(a==='available'||b==='available'))return {label:'NEED EVIDENCE',a,b,official,monitor:latest,result};
 if(a==='unavailable'&&b==='unavailable')return {label:'UNAVAILABLE',a,b,official,monitor:latest,result};
 if(a==='available')return {label:'CHECK AVAILABILITY IN OFFICIAL',a,b,official,monitor:latest,result};
 if(b==='available')return {label:'CHECK AVAILABILITY IN MONITOR',a,b,official,monitor:latest,result};
 if(a==='unavailable'&&b==='unknown')return {label:'CHECK AVAILABILITY IN OFFICIAL',a,b,official,monitor:latest,result};
 if(b==='unavailable'&&a==='unknown')return {label:'CHECK AVAILABILITY IN MONITOR',a,b,official,monitor:latest,result};
 return {label:'NEED EVIDENCE',a,b,official,monitor:latest,result};
}
function planMatches(plan,type){
 const id=type.provider_room_type_id==null?'':String(type.provider_room_type_id);
 if(id&&(String(plan.roomTypeId||'')===id||String(plan.sourceId||'')===id))return true;
 const expected=norm(type.name),actual=norm(plan.roomTypeName||plan.name);
 return !!expected&&expected===actual;
}
function sourceRecord(site,type){
 const records=site?.sourceEvidence?.page?.records||[];const id=type.provider_room_type_id==null?'':String(type.provider_room_type_id);
 return records.find(r=>id&&(String(r.roomTypeId||'')===id||String(r.sourceId||'')===id))||records.find(r=>norm(r.name)===norm(type.name))||null;
}
function finding(site,plans,type,snapshot){
 const candidates=plans.filter(p=>planMatches(p,type));
 const official=sourceRecord(site,type),audit=(site?.sourceEvidence?.units||[]).find(u=>String(u.roomTypeId)===String(type.provider_room_type_id));
 const check=Math.max(Number(site?.lastChecked)||0,...candidates.map(p=>Number(p.checkedAt)||0));
 const stale=!check||Date.now()-check>Math.max(180000,(snapshot.settings?.interval||60)*2500);
 const run=snapshot.validationRun;
 if(run?.status==='running'&&check<run.startedAt)return {label:'Checking this room type…',className:'pending',unit:'Waiting for official page response',checked:date(check)};
 if(site?.paused)return {label:'Paused for provider verification / tab recovery',className:'unknown',unit:site.status||'Manual recovery required',checked:date(check)};
 if(site?.errorType)return {label:'Source error; retry scheduled',className:'unknown',unit:site.status||site.errorType,checked:date(check)};
 if(!site||!check||stale)return {label:'Not checked recently',className:'unknown',unit:site?.status||'No fresh result',checked:date(check)};
 if(!candidates.length)return {label:'Not returned by source; availability unknown',className:'unknown',unit:'Do not count as unavailable',checked:date(check)};
 const latest=[...candidates].sort((a,b)=>(Number(b.checkedAt)||0)-(Number(a.checkedAt)||0));
 const availableUnit=latest.find(p=>p.status==='available'&&p.entityType==='unit'&&p.providerListingId);
 if(availableUnit){
  const monitored=new Set(candidates.filter(p=>p.entityType==='unit'&&p.status==='available').map(p=>String(p.providerListingId||'' )).filter(Boolean));
  const sourceIds=new Set((audit?.unitIds||official?.unitIds||[]).map(String));
  if(audit?.complete){const missing=[...sourceIds].filter(id=>!monitored.has(id)),extra=[...monitored].filter(id=>!sourceIds.has(id));
   if(missing.length)return {label:'Possible missed official unit',className:'unknown',unit:`Official unit ID(s) absent from monitor: ${missing.join(', ')}. Automatic retry continues.`,checked:date(check)};
   if(extra.length)return {label:'Monitor unit not in current official evidence',className:'unknown',unit:`Monitor unit ID(s) not in official selectable rows: ${extra.join(', ')}. Automatic retry continues.`,checked:date(check)};
   return {label:'Official and monitor unit IDs match',className:'verified',unit:`${[...sourceIds].join(', ')||'No selectable units'} · ${availableUnit.name} · independent page pass matched`,checked:date(availableUnit.checkedAt||check)};
  }
  if(official?.status==='unavailable')return {label:'Source and monitor disagree',className:'unknown',unit:`Monitor found ${availableUnit.providerListingId}, but independent official room-type pass says unavailable. Automatic retry continues.`,checked:date(check)};
  return {label:'Selectable unit signal; cross-check incomplete',className:'partial',unit:`${availableUnit.providerListingId} · ${availableUnit.name} · unit-level source comparison not complete`,checked:date(availableUnit.checkedAt||check)};
 }
 const availableType=latest.find(p=>p.status==='available');
 if(availableType){
  if(official?.status==='unavailable')return {label:'Source and monitor disagree',className:'unknown',unit:`Monitor signals availability but independent official pass says unavailable. Automatic retry continues.`,checked:date(check)};
  if(official?.status==='available')return {label:'Room-type signals agree; unit not confirmed',className:'partial',unit:`${availableType.name} · both page passes show a room-type signal; no selectable unit ID`,checked:date(availableType.checkedAt||check)};
  return {label:'Room-type signal; source cross-check unclear',className:'partial',unit:`${availableType.name} · ${availableType.evidence||'Availability signal without unit ID'}`,checked:date(availableType.checkedAt||check)};
 }
 const unavailable=latest.find(p=>p.status==='unavailable');
 if(unavailable){if(official?.status==='available')return {label:'Source and monitor disagree',className:'unknown',unit:'Independent official pass signals availability but monitor says unavailable. Automatic retry continues.',checked:date(check)};return {label:'Official page reports unavailable',className:'unavailable',unit:`${unavailable.name} · ${unavailable.evidence||'Explicit unavailable signal'}`,checked:date(unavailable.checkedAt||check)};}
 const unknown=latest[0];
 return {label:'Needs review; automatic retry continues',className:'unknown',unit:`${unknown.name} · ${unknown.evidence||site.status||'No explicit availability signal'}`,checked:date(unknown.checkedAt||check)};
}
function renderLive(snapshot){
 const rows=[];
 for(const target of snapshot.targets||[]){
  const site=snapshot.sites?.[target.monitor_id],plans=Object.values(site?.plans||{}),matched=new Set();
  for(const type of target.room_types||[]){
   const candidates=plans.filter(p=>planMatches(p,type));for(const item of candidates)matched.add(item);
   const result=finding(site,plans,type,snapshot),decision=availabilityDecision(site,plans,type,snapshot);
   const status=cell(decision.label);status.className='status '+(decision.label==='AVAILABLE'?'verified':decision.label==='UNAVAILABLE'?'unavailable':decision.label.startsWith('CHECK')?'partial':'unknown');
   rows.push(row([target.name,type.name,type.provider_room_type_id,status,result.unit,result.checked,linkCell(type.source_url||target.source_url)]));
  }
  for(const plan of plans.filter(p=>!matched.has(p))){
   const type={name:plan.roomTypeName||plan.name,provider_room_type_id:plan.roomTypeId||plan.sourceId},result=finding(site,plans,type,snapshot),decision=availabilityDecision(site,plans,type,snapshot),status=cell(decision.label);status.className='status '+(decision.label==='AVAILABLE'?'verified':decision.label==='UNAVAILABLE'?'unavailable':decision.label.startsWith('CHECK')?'partial':'unknown');
   rows.push(row([target.name,plan.roomTypeName||plan.name,plan.roomTypeId||plan.sourceId,status,result.unit,result.checked,linkCell(plan.bookingUrl||target.source_url)]));
  }
 }
 $('live-room-types').replaceChildren(...rows);
 const run=snapshot.validationRun;
 $('run-status').textContent=run?`${run.status==='running'?'Verification in progress':'Last run completed'} · ${date(run.startedAt)}${run.completedAt?' – '+date(run.completedAt):''} · ${snapshot.enabled?'monitoring remains on':'monitoring stopped'}`:`${snapshot.enabled?'Monitoring is on':'Monitoring is off'} · no explicit validation run yet.`;
}
let refreshing=null;
function refreshLive(){
 if(refreshing)return refreshing;
 refreshing=(async()=>{
  try{
   const [data,snapshot]=await Promise.all([readV0(),readValidationSnapshot()]);
   renderLive(snapshot);renderV0(data,snapshot);return snapshot;
  }catch(error){
   for(const id of ['monitors','buildings','room-types','integrity','live-room-types'])$(id).replaceChildren();
   $('connection').textContent=`Live validation unavailable: ${error.message}`;$('connection').className='notice error';
   $('run-status').textContent='Live monitor connection unavailable; availability is unknown.';return null;
  }
 })().finally(()=>{refreshing=null;});
 return refreshing;
}
$('run-verification').addEventListener('click',async()=>{
 const button=$('run-verification');button.disabled=true;$('run-status').textContent='Starting an immediate validation cycle for all connected properties…';
 try{
  await runValidationNow();let snapshot=await refreshLive();
  for(let attempt=0;snapshot?.validationRun?.status==='running'&&attempt<60;attempt++){
   await new Promise(resolve=>setTimeout(resolve,2000));snapshot=await refreshLive();
  }
  if(snapshot?.validationRun?.status==='running')$('run-status').textContent='Some official pages have not responded yet. Their rows stay pending/unknown and the monitor will retry.';
 }catch(error){$('run-status').textContent=`Could not run live validation: ${error.message}`;}
 finally{button.disabled=false;}
});
await refreshLive();setInterval(refreshLive,5000);
