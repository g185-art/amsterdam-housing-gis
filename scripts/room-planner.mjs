// Local only. No provider requests or outgoing notifications.
import fs from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {createPlanner} from '../outputs/Amsterdam-Housing-Watch/model/room-planner.js';
import {validateSnapshot} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const dir=process.env.AHI_PLANNER_HOME||path.join(homedir(),'.ahi');
const file=path.join(dir,'room-planner.json');
const storage={
 getItem(){
  if(!fs.existsSync(file))return null;
  return fs.readFileSync(file,'utf8');
 },
 setItem(key,value){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,value,{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,file);
 }
};
const catalog=JSON.parse(fs.readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url)));
const snapshot=process.env.AHI_V0_FILE?validateSnapshot(JSON.parse(fs.readFileSync(process.env.AHI_V0_FILE))):null;
const planner=createPlanner(catalog,{storage,snapshot});
const [action='list',...args]=process.argv.slice(2);
const output=value=>console.log(JSON.stringify(value,null,2));
switch(action){
 case 'save':case 'remove':case 'track':case 'untrack':case 'dismiss':
  for(const id of args){
   if(action==='dismiss')planner.dismiss(id);
   else if(action==='save'||action==='remove')planner.favorite(id,action==='save');
   else planner.track(id,action==='track');
  }
  output(planner.favorites);break;
 case 'compare':output(planner.compare(args));break;
 case 'alerts':output(planner.alerts);break;
 case 'favorites':output(planner.favorites);break;
 case 'list':case 'filter':case 'reset':{
  if(action==='filter')planner.filter(JSON.parse(args[0]));
  if(action==='reset')planner.resetFilters();
  output({filters:planner.search,alerts:planner.alerts,rooms:planner.list().map(r=>({
   id:r.id,building:r.building,room:r.room,monthlyFromEur:r.monthly?r.monthly.low/100:null,
   status:r.availability,bikeMinutes:r.commute[planner.search.campus]?.bikeMinutes
  }))});
  break;
 }
 default:throw Error('Use list, filter, reset, save, remove, favorites, track, untrack, alerts, dismiss or compare');
}
if(!planner.persistent){console.error('Planner preferences could not be saved.');process.exitCode=1;}
