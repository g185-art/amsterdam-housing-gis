import {packageExtension} from './package-extension.mjs';
import {propertyPhotos} from '../outputs/Amsterdam-Housing-Watch/website/property-photos.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateSubscriptionPortal} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
const subscriptionPortal=validateSubscriptionPortal(process.env.WEBSITE_SUBSCRIPTIONS_URL);
import {projectV0} from '../outputs/Amsterdam-Housing-Watch/model/v0-projection.js';
import {parseRegistry} from '../outputs/Amsterdam-Housing-Watch/gis/registry.js';
import {PROVIDER_REGISTRY,TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const source=path.join(root,'outputs/Amsterdam-Housing-Watch');
const properties=parseRegistry(JSON.parse(await fs.readFile(path.join(source,'gis/exports/student_housing.geojson'),'utf8')));
const pick=(row,keys)=>Object.fromEntries(keys.map(key=>[key,row[key]??null]));
// Canonical projection runs at build time only. Website code never imports collectors.
const buildings=projectV0({properties,targets:{},now:0}).buildings;
const profileKeys=['source_checked_at','rent_source','rent_verified_at','rent_note','allocation_mode','allocation_source_url','housing_source_url','service_cost_min','service_cost_max','service_cost_note','eligibility_summary','room_type','status','opening_date','closing_date','location_note','location_precision'];
const roomKeys=['id','name','size_m2','size_min_m2','size_max_m2','capacity','furnished','private_bathroom','private_kitchen','rent_min','rent_max','rent_basis','source_url','source_checked_at','rent_source_url','rent_verified_at','capacity_source_url','capacity_verified_at','allowance_claim','allowance_source_url','allowance_verified_at','furnished_verified_at','historical_rent_min','historical_rent_max','historical_rent_effective_from','historical_rent_source_url','service_cost_min','service_cost_max','service_cost_source_url','service_cost_verified_at','allowance_condition','capacity_adults','capacity_children','capacity_restriction','capacity_conflict','reported_capacity','capacity_conflict_source_url'];
const catalog={catalogVersion:'1',contractVersion:'0',buildings,providers:PROVIDER_REGISTRY.map(p=>pick(p,['id','name','color','showInPrimaryUI'])),profiles:Object.fromEntries(properties.map(p=>{
 const target=Object.values(TARGETS).find(t=>t.building_id===p.id&&t.active&&t.monitoringSupported);
 return [p.id,{...pick(p,profileKeys),monitorSupported:!!target,catalogRooms:(p.room_types||[]).map(r=>pick(r,roomKeys))}];
}))};
import '../outputs/Amsterdam-Housing-Watch/providers/page-sources.js';
// Static building facts only, separate from the V0 inventory projection.
const units={
 'h2s-7even':[['Maisonette',74,74],['Apartment',45,117]],
 'h2s-europahuis':[['Studio',24,79],['Loft',38,49],['Apartment',33,67]],
 'h2s-java':[['Apartment'],['Maisonette']],
 'h2s-sloten':[['Apartment']],
 'h2s-twin':[['Twin 1 · 2 bedrooms',73,97],['Twin 1 · 3 bedrooms',98,113],['Twin 1 · 4 bedrooms',110,126]],
 'h2s-wfc':[['Studio',19,74],['Loft',42,74],['Apartment',50,71]]
};
catalog.providers.find(p=>p.id==='holland2stay').name='Codomo (Holland2Stay)';
for(const {id,url,factsUrl=url} of Object.values(globalThis.PageWatches)){
 const b=buildings.find(b=>b.building_id===id),p=catalog.profiles[id];
 b.eligibility_source=b.source_url=b.application_url=p.housing_source_url=factsUrl;
 p.pageWatchUrl=url;
 for(const [name,min,max] of units[id]||[]){
  const roomId=id+':type:'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  if(p.catalogRooms.some(r=>r.id===roomId))continue;
  p.catalogRooms.push(pick({id:roomId,name,
   size_m2:min===max?min:null,size_min_m2:min,size_max_m2:max,
   source_url:factsUrl,source_checked_at:'2026-12-14'},roomKeys));
 }
}
const text=JSON.stringify(catalog,null,2)+'\n',catalogFile=path.join(source,'website/catalog.json');
if(process.argv.includes('--check')){
 if(await fs.readFile(catalogFile,'utf8')!==text)throw Error('Website catalog drift: run npm run build:website');
 console.log('PASS website catalog matches canonical GIS/V0 projection');
}else{
 await fs.writeFile(catalogFile,text);
 const destination=path.join(root,'work/website-dist');
 // This directory is disposable output, never a user-maintained source directory.
 const stat=await fs.lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(stat?.isSymbolicLink())throw Error('Refusing to build into a symlink');
 await fs.rm(destination,{recursive:true,force:true});
 await fs.mkdir(destination,{recursive:true});
 for(const file of ['index.html','navigation.css',...['ahi-social-v1.png','app.js','application-info.js','assistant-state.js','assistant-view.js','catalog.json','config.json','map.js','messages.js','room-search.js','site.css','property-photos.js'].map(f=>'website/'+f),'vendor/leaflet',...Object.values(propertyPhotos).flat().map(photo=>'website/photos/'+photo.file),'model/website-client.js','model/data-contract-v0.js','model/catalog-facts.js']){
  const to=path.join(destination,file);await fs.mkdir(path.dirname(to),{recursive:true});await fs.cp(path.join(source,file),to,{recursive:true});
 }
 await packageExtension(source,path.join(destination,'website/ahi-extension.zip'));
 const endpoint=process.env.WEBSITE_V0_ENDPOINT||null;
 if(endpoint){const relative=endpoint.startsWith('/')&&!endpoint.startsWith('//');const url=new URL(endpoint,'https://public.invalid');if((!relative&&url.protocol!=='https:')||url.username||url.password||url.search||url.hash)throw Error('Use a public HTTPS or same-origin V0 endpoint without credentials or query parameters');}
 await fs.writeFile(path.join(destination,'website/config.json'),JSON.stringify({v0Endpoint:endpoint,allowLocalExtension:false,subscriptionPortal,...(process.env.AHI_CATALOG_FACTS==='1'?{catalogFactsEndpoint:'/api/catalog-facts'}:{})})+'\n');
 const index=await fs.readFile(path.join(destination,'index.html'),'utf8');
 await fs.writeFile(path.join(destination,'index.html'),index.replace('<body>',process.env.AHI_DEVICE_SITE==='1'?'<body data-public-site="true" data-device-site="true">':'<body data-public-site="true">'));
 console.log('Built standalone static website in work/website-dist (no server credentials or extension runtime).');
}
