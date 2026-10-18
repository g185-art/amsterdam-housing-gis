// Synthetic observations for contract/browser tests only; never shipped in website assets.
import fs from 'node:fs/promises';
import {projectV0} from '../../outputs/Amsterdam-Housing-Watch/model/v0-projection.js';
import {TARGETS} from '../../outputs/Amsterdam-Housing-Watch/providers/registry.js';
import {providers} from '../../outputs/Amsterdam-Housing-Watch/providers/index.js';
import {emptyHistory,reduceObservation} from '../../outputs/Amsterdam-Housing-Watch/history/reducer.js';
const properties=JSON.parse(await fs.readFile(new URL('../../data/processed/student_housing_buildings.json',import.meta.url),'utf8')).buildings;
export function websiteFixture(now=Date.now()){
 const state={enabled:true,settings:{interval:60},sites:{}},histories={};
 for(const id of Object.keys(TARGETS).filter(id=>TARGETS[id].active)){
  const listing=providers[id].normalize({sourceId:'100',roomTypeId:'100',name:'Synthetic website test type',status:'available',rent:'€ 1200',evidence:'Fixture only'},now);
  histories[id]=reduceObservation(emptyHistory(id),{provider:id,observed_at:listing.observed_at,track_catalog:true,listings:[listing]}).state;
  state.sites[id]={lastChecked:now,lastGood:now,tabId:1,plans:{type:{status:'available',checkedAt:now}},diagnostics:{status:'monitor_ok_available'}};
 }
 return projectV0({properties,targets:TARGETS,state,histories,now,verifiedTargets:['domain']});
}
