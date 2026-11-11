import {applicationInformation} from './application-info.js';

export const storageKey='housing.application-assistant';
export const targetIds=Object.freeze(Object.keys(applicationInformation));
export const modes=Object.freeze(['NOTIFY_ONLY','ASSISTED','AUTHORIZED_AUTOMATION_INTEREST']);
export const progressStates=Object.freeze(['SAVED','PREPARING','READY_TO_REVIEW','OFFICIAL_SITE_OPENED','USER_REPORTED_SUBMITTED','USER_REPORTED_RESPONSE']);
export const checklist=Object.freeze({
 eligibility:'eligibility',costs:'rent',documents:'documents',room:'eligibility',refund:'fee',link:'application',personal:null
});
export const limits=Object.freeze({maxRentEur:[1,20000],maxFeeEur:[0,10000]});
export const emptyTarget=()=>({roomTypeId:null,completed:[],progress:'SAVED'});
export const selectedTarget=(state,id)=>Object.hasOwn(state.targets,id)&&state.targets[id].paused!==true;
export function setTargetSelected(state,id,selected){
 if(!targetIds.includes(id))return;
 if(selected){state.targets[id]??=emptyTarget();delete state.targets[id].paused;}
 else if(Object.hasOwn(state.targets,id))state.targets[id].paused=true;
}
export const defaults=()=>({version:1,mode:'ASSISTED',maxRentEur:null,maxFeeEur:null,moveIn:null,targets:{}});
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

export function budget(value,key){
 if(value===null||value==='')return null;
 if(!limits[key]||!['number','string'].includes(typeof value)||!/^\d+(?:[.,]\d{1,2})?$/.test(String(value)))return undefined;
 const n=Number(String(value).replace(',','.')),[min,max]=limits[key];
 return n>=min&&n<=max?n:undefined;
}
export function moveInDate(value){
 if(value===null||value==='')return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'0001-01-01')return undefined;
 const date=new Date(value);
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value?value:undefined;
}
export function roomOptions(catalog,id){
 const info=applicationInformation[id],rooms=catalog?.profiles?.[id]?.catalogRooms;
 if(!targetIds.includes(id)||!Array.isArray(rooms))return [];
 const officialHost=new URL(info.website.url).host;
 const booking=catalog.buildings?.find(b=>b.building_id===id)?.application_url;
 const ids=new Map();
 for(const room of rooms){
  if(typeof room?.id!=='string'||!room.id.startsWith(id+':type:')||!room.name)continue;
  try{
   const u=new URL(room.source_url);
   if(u.protocol!=='https:'||u.username||u.password||(u.host!==officialHost&&u.href!==booking))continue;
  }catch{continue;}
  ids.set(room.id,ids.has(room.id)?null:room);
 }
 return [...ids.values()].filter(Boolean);
}
export function validatePreferences(raw,catalog){
 const out=defaults(),errors=[];
 if(!object(raw)||raw.version!==1)return {value:out,errors:['version']};
 if(modes.includes(raw.mode))out.mode=raw.mode;else errors.push('mode');
 for(const key of Object.keys(limits)){
  const n=budget(raw[key],key);
  if(n===undefined)errors.push(key);else out[key]=n;
 }
 const move=moveInDate(raw.moveIn);
 if(move===undefined)errors.push('moveIn');else out.moveIn=move;
 if(!object(raw.targets))errors.push('targets');
 else for(const [id,entry] of Object.entries(raw.targets)){
  if(!targetIds.includes(id)||!object(entry)){errors.push('targets');continue;}
  const target=emptyTarget();
  if(entry.paused===true)target.paused=true;
  else if(entry.paused!==undefined&&entry.paused!==false)errors.push('targets');
  if(progressStates.includes(entry.progress))target.progress=entry.progress;else errors.push('progress');
  if(Array.isArray(entry.completed)){
   target.completed=Object.keys(checklist).filter(k=>entry.completed.includes(k));
   if(entry.completed.some(k=>!Object.hasOwn(checklist,k)))errors.push('checklist');
  }else errors.push('checklist');
  if(entry.roomTypeId!==null){
   if(roomOptions(catalog,id).some(r=>r.id===entry.roomTypeId))target.roomTypeId=entry.roomTypeId;
   else errors.push('room');
  }
  out.targets[id]=target;
 }
 return {value:out,errors};
}
export function loadPreferences(storage,catalog){
 try{
  const serialized=storage().getItem(storageKey);
  if(serialized===null)return {value:defaults(),status:null};
  let raw;try{raw=JSON.parse(serialized);}catch{return {value:defaults(),status:'recovered'};}
  if(Number.isInteger(raw?.version)&&raw.version>1)return {value:defaults(),status:'newer'};
  const {value,errors}=validatePreferences(raw,catalog);
  return {value,status:errors.length?'recovered':null};
 }catch{return {value:defaults(),status:'storageError'};}
}
export function savePreferences(storage,raw,catalog){
 const {value,errors}=validatePreferences(raw,catalog);
 if(errors.length)return 'invalid';
 try{
  const local=storage();
  let version;try{version=JSON.parse(local.getItem(storageKey))?.version;}catch{}
  if(Number.isInteger(version)&&version>1)return 'newer';
  local.setItem(storageKey,JSON.stringify(value));
  return 'saved';
 }catch{return 'storageError';}
}
export function resetPreferences(storage){
 try{storage().removeItem(storageKey);return 'reset';}catch{return 'storageError';}
}
