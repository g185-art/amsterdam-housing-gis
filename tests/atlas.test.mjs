import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseRegistry,filterBuildings,joinBuildingObservations} from '../outputs/Amsterdam-Housing-Watch/gis/registry.js';
const source=()=>JSON.parse(fs.readFileSync('gis/exports/student_housing.geojson','utf8'));
test('registry loads canonical dataset and preserves null geometry',()=>{
 const input=source(),rows=parseRegistry(input);assert.ok(rows.length>=10);
 assert.equal(rows[0].id,input.features[0].id);
 input.features[0].geometry=null;input.features[0].properties.latitude=null;input.features[0].properties.longitude=null;
 assert.equal(parseRegistry(input)[0].geocode,null);
 assert.throws(()=>parseRegistry({type:'FeatureCollection',features:[{type:'Feature'}]}));
});
test('all six providers and honest building filters',()=>{
 const rows=parseRegistry(source());assert.equal(new Set(rows.map(p=>p.provider)).size,6);
 for(const provider of new Set(rows.map(p=>p.provider)))assert.ok(filterBuildings(rows,{providers:[provider]}).every(p=>p.provider===provider));
 assert.ok(filterBuildings(rows,{studentOnly:true}).every(p=>p.student_only===true));
 assert.ok(filterBuildings(rows,{mixedOnly:true}).every(p=>p.student_only===false));
 assert.deepEqual(filterBuildings(rows,{monitorOnly:true}).map(p=>p.id).sort(),['domain-diemen', 'domain-south-east', 'se-minervahaven',  'xior-karspeldreef', 'xior-naritaweg']);
 assert.equal(filterBuildings(rows,{maxRent:1300}).length,0); // unknown is not zero
});
test('monitor link uses building identity, never provider alone; no invented inventory',()=>{
 const rows=parseRegistry(source());
 const f={properties:{provider:'domain',building_id:'domain-south-east',current_available:true,observation_fresh:true,last_seen:'2026-09-23T09:00:00Z'}};
 const joined=joinBuildingObservations(rows,[f],{domain:{status:'healthy',last_good:Date.parse('2026-09-23T09:00:00Z')}});
 const se=joined.find(p=>p.id==='domain-south-east'),diemen=joined.find(p=>p.id==='domain-diemen');
 assert.equal(se.available_floorplan_count,1);assert.equal(se.availability_count,null);assert.equal(se.availability_status,'available');
 assert.equal(diemen.availability_status,'unknown');assert.equal(diemen.last_checked,null);
 const stale=joinBuildingObservations(rows,[{properties:{...f.properties,current_available:false,observation_fresh:false}}],{});
 assert.equal(stale.find(p=>p.id===se.id).available_floorplan_count,null);
});
test('QGIS and packaged registry are byte-identical',()=>{
 assert.deepEqual(fs.readFileSync('gis/exports/student_housing.geojson'),fs.readFileSync('outputs/Amsterdam-Housing-Watch/gis/exports/student_housing.geojson'));
});

test('map renders every located building and routes clicks to inspector without popup',async()=>{
 const {createHousingMap}=await import('../outputs/Amsterdam-Housing-Watch/gis/map.js');
 const groups=[],created=[];let selection,fit;
 const group=()=>{const g={items:[],addTo(){return this;},clearLayers(){this.items=[];},addLayer(m){this.items.push(m);},zoomToShowLayer(m,cb){cb();}};groups.push(g);return g;};
 const map={setView(){return this;},addLayer(){},removeLayer(){},hasLayer(){return true;},fitBounds(v){fit=v;},remove(){}};
 globalThis.L={map:()=>map,control:{zoom:()=>({addTo(){}}),scale:()=>({addTo(){}})},
  tileLayer:()=>({addTo(){return this;},on(){return this;}}),layerGroup:group,markerClusterGroup:group,
  circleMarker:()=>({bindTooltip(){return this;},addTo(){return this;}}),
  circle:()=>({addTo(){return this;},getBounds(){throw Error('Unattached Leaflet circle has no projected bounds');}}),
  latLng:c=>({toBounds:m=>({center:c,size:m})}),divIcon:x=>x,
  marker:(point,options)=>{const handlers={};const m={point,options,getLatLng(){return point;},on(event,fn){handlers[event]=fn;},fire(event){handlers[event]?.();}};created.push(m);return m;}};
 try{
  const view=createHousingMap(x=>selection=x),rows=parseRegistry(source());
  assert.equal(fit.size,21000);
  const settings={providers:[...new Set(rows.map(p=>p.provider))],radiusKm:10,showBasemap:true,showProperties:true,showListings:true,showRings:true};
  view.draw({properties:rows},[],settings);
  assert.equal(created.length,rows.filter(p=>p.geocode).length);
  const row=rows.find(p=>p.id==='domain-diemen');view.selectBuilding(row.id);
  assert.equal(selection.property.id,row.id);
  assert.ok(created.some(m=>m.options.title.includes('Canvas Student Amsterdam Diemen')));
  assert.ok(created.every(m=>!('bindPopup' in m)));
 }finally{delete globalThis.L;}
});

test('read model joins legacy OD/OC without mutating history; gaps and provider errors stay unknown',async()=>{
 const {buildGISData,filterFeatures}=await import('../outputs/Amsterdam-Housing-Watch/gis/data.js');
 const {providers}=await import('../outputs/Amsterdam-Housing-Watch/providers/index.js');
 const {emptyHistory,reduceObservation}=await import('../outputs/Amsterdam-Housing-Watch/history/reducer.js');
 const now=Date.parse('2026-09-23T09:00:00Z'),at=new Date(now).toISOString(),histories={};
 for(const provider of ['domain','campus'])histories[provider]=reduceObservation(emptyHistory(provider),{provider,observed_at:at,listings:[providers[provider].normalize({name:'Standard',status:'available',rent:'€ 900'},at)]}).state;
 const before=JSON.stringify(histories),properties=parseRegistry(source());
 const state={enabled:true,settings:{interval:60},sites:{domain:{lastGood:now},campus:{lastGood:now}}};
 const data=buildGISData({histories,properties,state,now});
 assert.equal(data.features.length,2);assert.deepEqual(data.features.map(f=>f.properties.building_id).sort(),['campus-diemen','domain-south-east']);
 assert.equal(filterFeatures(data,{maxRent:1000}).length,1); // static building rents remain null
 assert.equal(data.properties.find(p=>p.id==='domain-diemen').last_checked,null);
 const failed=buildGISData({histories,properties,state,now,errors:{domain:'read failure'}});
 assert.equal(failed.features.find(f=>f.properties.provider==='domain').properties.current_available,false);
 assert.equal(failed.features.find(f=>f.properties.provider==='campus').properties.current_available,false);
 const stale=buildGISData({histories,properties,state,now:now+3600000});
 assert.equal(stale.features.filter(f=>f.properties.current_available).length,0);
 assert.equal(JSON.stringify(histories),before);
 for(const provider of ['xior-karspeldreef','xior-naritaweg']){
  const listing=providers[provider].normalize({sourceId:'1',name:'Example',status:'available'},at);
  const history=reduceObservation(emptyHistory(provider),{provider,observed_at:at,listings:[listing]}).state;
  const experiment=buildGISData({histories:{[provider]:history},properties,state:{enabled:true,sites:{[provider]:{lastGood:now}}},now});
  const row=[...experiment.features,...experiment.unlocated][0];
  assert.equal((row.properties||row).current_available,false);
 }
});

test('portable client preserves static registry during Chrome failure and offline imports are not live',async()=>{
 const {createGISClient}=await import('../outputs/Amsterdam-Housing-Watch/gis/client.js');
 const {providers}=await import('../outputs/Amsterdam-Housing-Watch/providers/index.js');
 const {emptyHistory,reduceObservation}=await import('../outputs/Amsterdam-Housing-Watch/history/reducer.js');
 const prior={fetch:globalThis.fetch,chrome:globalThis.chrome,location:globalThis.location};
 globalThis.fetch=async()=>({ok:true,json:async()=>source()});
 globalThis.location={protocol:'chrome-extension:'};globalThis.chrome={runtime:{sendMessage:async()=>{throw Error('worker unavailable');}}};
 try{
  const client=createGISClient(),failed=await client.read();assert.equal(failed.source_mode,'extension-unavailable');assert.equal(failed.properties.length,18);
  const at=new Date().toISOString();client.importHistory(reduceObservation(emptyHistory('domain'),{provider:'domain',observed_at:at,listings:[providers.domain.normalize({name:'Standard',status:'available',rent:'€ 900'},at)]}).state);
  const imported=await client.read();assert.equal(imported.source_mode,'import');assert.equal(imported.features.length,1);assert.equal(imported.features[0].properties.current_available,false);
  assert.throws(()=>client.importHistory({schema_version:1,provider:'xior',listings:{},events:[]}));
 }finally{Object.assign(globalThis,prior);}
});

test('details use safe text and reject executable or credentialed URLs',async()=>{
 const {parseHTML}=await import('linkedom');const {propertyDetails}=await import('../outputs/Amsterdam-Housing-Watch/gis/views.js');
 const {document}=parseHTML('<html><body></body></html>');globalThis.document=document;
 try{
  const p={...parseRegistry(source())[0],room_types:[{name:'<img>',source_url:'javascript:bad()',allowance_source_url:'https://user:pass@example.com'}],name:'<img src=x onerror=bad()>',official_url:'javascript:bad()',address_source:'https://user:password@example.com',source_url:null,eligibility_source:null};
  const view=propertyDetails(p);assert.equal(view.querySelectorAll('img,a').length,0);assert.match(view.textContent,/<img/);assert.match(view.textContent,/Unknown/);
 }finally{delete globalThis.document;}
});

test('building coordinates live only in generated data, not frontend JS',()=>{
 const scripts=fs.readdirSync('outputs/Amsterdam-Housing-Watch/gis').filter(n=>n.endsWith('.js')).map(n=>fs.readFileSync('outputs/Amsterdam-Housing-Watch/gis/'+n,'utf8')).join('\n');
 for(const f of source().features)if(f.geometry)for(const c of f.geometry.coordinates)assert.ok(!scripts.includes(String(c)),`manually duplicated coordinate: ${c}`);
});

test('Canvas and both former names resolve only within the historical campus provider',async()=>{
 const {propertyFor}=await import('../outputs/Amsterdam-Housing-Watch/gis/properties.js');
 const rows=parseRegistry(source());
 for(const building of ['Canvas Student Amsterdam Diemen','OurCampus Amsterdam Diemen','Campus Diemen Zuid']){
  const row=propertyFor({provider:'campus',building},rows);
  assert.equal(row.id,'campus-diemen');assert.equal(row.monitor_supported,false);
  assert.equal(propertyFor({provider:'domain',building},rows),null);
  assert.equal(propertyFor({provider:'campus',building,building_id:'domain-diemen'},rows),null);
 }
});
test('catalog distinguishes dated tariffs, inclusive rates and conflicting charges',async()=>{
 const {parseHTML}=await import('linkedom');
 const {propertyDetails}=await import('../outputs/Amsterdam-Housing-Watch/gis/views.js');
 globalThis.document=parseHTML('<html></html>').document;
 try {
  const rows=parseRegistry(source());
  const rooms=rows.flatMap(p=>p.room_types??[]);
  assert.equal(new Set(rooms.map(r=>r.id)).size,rooms.length);
  assert.ok(rooms.length>=81);
  const show=id=>propertyDetails(rows.find(p=>p.id===id));
  assert.match(show('se-amstel').textContent,/Old price list/);
  assert.match(show('se-amstel').textContent,/€834/);
  assert.match(show('se-zuidas').textContent,/€793/);
  assert.match(show('se-zuidas').textContent,/2027-06-30/);
  assert.match(show('se-amstel').textContent,/€741–840/);
  assert.match(show('campus-diemen').textContent,/Internet included/);
  assert.match(show('social-west').textContent,/including utilities/);
  assert.match(show('h2s-java').textContent,/specific unit/);
  const dated=rooms.filter(r=>r.reference_rent);
  assert.equal(dated.length,27);
  for(const r of dated)assert.equal(r.rent_min,null);
  assert.match(show('se-ndsm').textContent,/Old price list/);
  assert.match(show('se-minervahaven').textContent,/including listed charges/);
  assert.match(show('xior-karspeldreef').textContent,/Conflicting amounts/);
  assert.match(show('social-city').textContent,/No verified student room types/);
  for(const r of rooms)assert.match(r.source_url,/^https:\/\//);
  assert.ok(show('se-amstel').querySelector('a[href="https://studentexperience.com/studios-amstel"]'));
 }finally{delete globalThis.document;}
});

test('monthly estimates keep historical, variable, conflicting and inclusive charges separate',async()=>{
 const {monthlyCost,buildingCost,compareCost,priceTrust}=await import('../outputs/Amsterdam-Housing-Watch/gis/budget.js');
 const rows=parseRegistry(source()),get=id=>rows.find(b=>b.id===id);
 const cost=id=>monthlyCost(get(id),get(id).room_types[0]);
 assert.equal(buildingCost(get('se-amstel')).low,83400);
 assert.equal(cost('se-amstel'),null);
 assert.equal(cost('social-west'),null);
 assert.equal(cost('xior-karspeldreef'),null);
 assert.equal(cost('se-minervahaven').low,184900);
 assert.equal(cost('se-ndsm'),null);
 assert.equal(buildingCost(get('se-ndsm')).low,99700);
 const range={low:112800,high:114300,kind:'range'};
 assert.equal(compareCost(range,1143),'within');
 assert.equal(compareCost(range,1142.99),'possible');
 assert.equal(compareCost(range,1127.99),'over');
 assert.equal(compareCost(cost('domain-diemen'),2000),'possible');
 assert.equal(compareCost(null,0),'unclear');
 assert.equal(filterBuildings(rows,{budgetCap:671.81}).length,0);
 assert.deepEqual(filterBuildings(rows,{budgetCap:834}).map(p=>p.id).sort(),['domain-south-east','se-amstel','se-zuidas']);
 const p=get('domain-diemen'),r=p.room_types[0];
 assert.equal(priceTrust(p,r,Date.parse(r.rent_verified_at || r.source_checked_at)),'published');
 assert.equal(priceTrust(p,r,Date.parse(r.rent_verified_at || r.source_checked_at)+91*86400000),'stale');
 assert.equal(priceTrust(p,r,0),'unknown');
 for(const [id,status] of Object.entries({'se-amstel':'historical','social-west':'dynamic','xior-karspeldreef':'conflict','h2s-java':'unknown'}))
   assert.equal(priceTrust(get(id),get(id).room_types[0]),status);
});
