// Reproducible extraction from captured official DOM. No network or invented facts.
import fs from 'node:fs';import {parseHTML} from 'linkedom';
import {providers} from '../outputs/Amsterdam-Housing-Watch/providers/index.js';
const dir='work/private-captures/',path='data/processed/student_housing_buildings.json';
if(!fs.existsSync(dir+'domain-dom.html'))throw Error('Private authorized captures required under work/private-captures/. Public builds use the committed catalog.');
const dataset=JSON.parse(fs.readFileSync(path));const clean=globalThis.RentCafe.clean;
const keys=['domain','domain-diemen','student-experience','xior-karspeldreef','xior-naritaweg'];
const common=['allocation_mode','speed_sensitive','release_pattern','furnished_options','private_bathroom','private_kitchen','application_url','allocation_source_url','housing_source_url','rent_basis','service_cost_min','service_cost_max','service_cost_note','room_types','eligibility_summary'];
for(const b of dataset.buildings)for(const k of common)if(!(k in b))b[k]=null;
const sources=[];
for(const key of keys){
 const a=providers[key],file=dir+key+'-dom.html',at=fs.statSync(file).mtime.toISOString(),doc=parseHTML(fs.readFileSync(file,'utf8')).document,result=a.parse(doc);
 if(result.error)throw Error(key+': '+result.error);
 const b=dataset.buildings.find(b=>b.id===a.building_id);const rows=result.plans.filter(p=>p.entityType!=='unit');
 b.room_types=rows.map(p=>{const l=a.normalize(p,at);return {id:b.id+':type:'+l.room_type_id,building_id:b.id,provider:b.provider,provider_room_type_id:l.room_type_id,name:l.room_type_name,size_m2:l.size_m2,size_min_m2:l.size_min_m2,size_max_m2:l.size_max_m2,capacity:l.capacity,furnished:l.furnished,private_bathroom:l.private_bathroom,private_kitchen:l.private_kitchen,rent_min:l.rent_min,rent_max:l.rent_max,rent_basis:l.rent_basis,source_url:a.url,source_checked_at:at,verification_status:'VERIFIED',missing_fields:[]};});
 b.application_url=a.url;b.housing_source_url=a.url;b.source_checked_at=at.slice(0,10);b.eligibility_summary=b.eligibility;
 b.allocation_mode=a.allocation_mode;b.speed_sensitive=String(a.speed_sensitive);b.release_pattern=key.startsWith('domain')?'rolling':a.release_pattern || null;b.allocation_source_url=key.startsWith('domain')?a.url:b.eligibility_source;
 if(key==='student-experience'){
 const source='https://studentexperience.com/student-housing/amsterdam/minervahaven/';const staticFile=dir+'se-property-dom.html',sdoc=parseHTML(fs.readFileSync(staticFile,'utf8')).document,seen=new Set();
 b.room_types=[];
 for(const card of sdoc.querySelectorAll('.studio-spec-slide')){
 const name=clean(card.querySelector('.spec-title span')?.textContent);if(!name||seen.has(name))continue;seen.add(name);
 const text=clean(card.textContent),size=text.match(/(\d+(?:,\d+)?\s*[-–]\s*\d+(?:,\d+)?)\s*m²/),price=text.match(/From\s*(€\s*[\d.,]+)\s*\/Month/);
 const numeric=globalThis.RentCafe.measurements(size?.[1]),p=globalThis.HousingListing.price(price?.[1],'nl-NL');
 const native=rows.find(r=>r.name.toLowerCase().replace(/ studio$/,'')===name.toLowerCase())?.roomTypeId || null;
 b.room_types.push({id:b.id+':type:'+encodeURIComponent(name.toLowerCase()),building_id:b.id,provider:b.provider,provider_room_type_id:native,name,
 size_m2:numeric.size ?? null,size_min_m2:numeric.sizeMin ?? null,size_max_m2:numeric.sizeMax ?? null,capacity:null,furnished:/Furnished/.test(text)?true:null,private_bathroom:true,private_kitchen:true,
 rent_min:p.rent_min,rent_max:null,rent_basis:'advertised_starting_price',contract_duration:/6 months/.test(text)?'6 months':null,source_url:source,source_checked_at:fs.statSync(staticFile).mtime.toISOString(),verification_status:'VERIFIED'});
 }
 b.official_url=source;b.housing_source_url=source;b.private_bathroom=true;b.private_kitchen=true;
 b.eligibility_summary='Enrolled in an educational institution; temporary stay up to one year, foreign nationality and permanent address outside the Netherlands; age 16+, with guardian permission under 18. Study, internship and PhD purposes accepted; official assessment applies.';
 b.eligibility=b.eligibility_summary;b.release_pattern=null;
 }else if(key.startsWith('xior')){
 b.private_bathroom=true;b.private_kitchen=true;
 // Preserve the officially stated total; do not repair the provider arithmetic.
 b.service_cost_min=key.endsWith('karspeldreef')?310:235.5;b.service_cost_max=key.endsWith('karspeldreef')?330:257;
 b.service_cost_note=key.endsWith('karspeldreef')?'Official monthly advance total EUR 310–330 conflicts with the listed components (EUR 210–230). Do not sum into total rent until clarified.':'Official monthly advance charges EUR 235.50–257; furniture amount varies. Exact unit total unverified.';
 }
 const lows=b.room_types.map(t=>t.rent_min).filter(Number.isFinite),highs=b.room_types.map(t=>t.rent_max);
 b.rent_min=lows.length?Math.min(...lows):null;b.rent_max=highs.length&&highs.every(Number.isFinite)?Math.max(...highs):null;
 b.rent_basis=b.rent_max===null?'advertised_starting_price':'published_floorplan_range';b.rent_source=b.housing_source_url;b.rent_verified_at=b.source_checked_at;
 b.rent_note='Observed published price references, not a guarantee of current inventory or total monthly cost.';
 b.furnished_options=[...new Set(b.room_types.map(t=>t.furnished).filter(v=>v!==null).map(v=>v?'furnished':'unfurnished'))].join(', ') || null;
 for(const t of b.room_types)t.missing_fields=['provider_room_type_id','capacity','size_min_m2','size_max_m2','furnished','private_bathroom','private_kitchen','rent_min','rent_max'].filter(k=>t[k]===null||t[k]===undefined);
 sources.push({building_id:b.id,source_url:a.url,captured_at:at,room_types_published:rows.length,available_room_types:rows.filter(p=>p.status==='available').length,evidence_file:file,http_status:null,transport:'browser DOM after official page flow',unit_available_state:key==='domain-diemen'?'VERIFIED':key.startsWith('xior')?'UNVERIFIED':'NOT_EXPOSED_IN_CAPTURE'});
}
fs.writeFileSync(path,JSON.stringify(dataset,null,2)+'\n');
fs.writeFileSync(dir+'coverage-evidence.json',JSON.stringify(sources,null,2)+'\n');
console.log('Updated five building profiles; canonical room types:',dataset.buildings.flatMap(b=>b.room_types || []).length);
