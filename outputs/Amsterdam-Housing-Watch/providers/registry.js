// Product capabilities. Adapter URLs/names are consumed, never copied here.
import {providers as adapters} from './index.js';
const rows=[
 ['student-experience','Student Experience','SE','#946baf','https://studentexperience.com'],
 ['domain','OurDomain','OD','#167970','https://www.thisisourdomain.nl'],
 ['campus','Canvas Student (OurCampus)','CS','#54719e','https://www.canvas-world.com/en/locations/netherlands/amsterdam/diemen'],
 ['social-hub','The Social Hub','SH','#b17c1c','https://www.thesocialhub.co'],
 ['holland2stay','Holland2Stay','H2','#ba684d','https://holland2stay.com'],
 ['xior','Xior','XI','#5966aa','https://www.xiorstudenthousing.eu']
];
const owner=id=>id==='domain-diemen'?'domain':id.startsWith('xior-')?'xior':id;
export const TARGETS=Object.freeze(Object.fromEntries(Object.entries(adapters).map(([id,adapter])=>{
 const deprecated=id==='campus',pending=id==='xior-brinktoren',supported=!deprecated&&!pending;
 return [id,Object.freeze({id,name:adapter.name,provider:owner(id),active:supported,deprecated,
 monitoringSupported:supported,gisSupported:true,historicalDataSupported:true,
 providerUrl:rows.find(r=>r[0]===owner(id))[4],applicationUrl:adapter.url,
 adapter:id,status:deprecated?'archived':pending?'source-unavailable':id.startsWith('xior-')?'experimental':'supported',
 showInPrimaryUI:!deprecated,building_id:adapter.building_id})];
})));
export const PROVIDER_REGISTRY=Object.freeze(rows.map(([id,name,short,color,providerUrl])=>{
 const targets=Object.values(TARGETS).filter(t=>t.provider===id),active=targets.some(t=>t.active);
 return Object.freeze({id,name,short,color,providerUrl,applicationUrl:null,active,deprecated:id==='campus',
 monitoringSupported:active,gisSupported:true,historicalDataSupported:targets.length>0,
 adapter:targets.map(t=>t.adapter),status:id==='campus'?'archived':active?'supported':'static-only',showInPrimaryUI:id!=='campus'});
}));
export const PRIMARY_PROVIDERS=PROVIDER_REGISTRY.filter(p=>p.showInPrimaryUI);
export const activeAdapters=Object.freeze(Object.fromEntries(Object.values(TARGETS).filter(t=>t.active&&t.monitoringSupported).map(t=>[t.id,adapters[t.adapter]])));
export function officialLink(url,targetId){
 try{const u=new URL(url),target=TARGETS[targetId];if(u.protocol!=='https:'||u.username||u.password||!target)return null;
 const application=new URL(target.applicationUrl),provider=new URL(target.providerUrl);
 return u.origin===application.origin||u.origin===provider.origin||(target.provider==='xior'&&u.hostname.endsWith('.securerc.co.uk'))?u.href:null;
 }catch{return null;}
}
