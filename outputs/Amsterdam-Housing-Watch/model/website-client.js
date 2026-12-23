import {mergeCatalogFacts} from './catalog-facts.js';
import {validateV0,validateCurrentAvailabilityV0} from './data-contract-v0.js';
const collections={buildings:'Building',monitorStatus:'MonitorStatus',roomTypes:'RoomType',listings:'Listing',history:'HistoryEvent'};
export function validateSnapshot(data){
 if(data?.contractVersion!=='0')throw Error('Unsupported housing contract');
 for(const [key,entity] of Object.entries(collections)){
  if(!Array.isArray(data[key]))throw Error('Missing '+key);
  for(const row of data[key])validateV0(entity,row);
 }
 const buildings=new Map(data.buildings.map(b=>[b.building_id,b]));
 const monitors=new Map(data.monitorStatus.map(m=>[m.monitor_id,m]));
 const rooms=new Map(data.roomTypes.map(r=>[r.room_type_id,r]));
 for(const [key,id] of [['buildings','building_id'],['monitorStatus','monitor_id'],['roomTypes','room_type_id'],['listings','listing_id'],['history','event_id']]){
  if(new Set(data[key].map(r=>r[id])).size!==data[key].length)throw Error('Duplicate '+key);
 }
 for(const row of [...data.monitorStatus,...data.roomTypes,...data.listings,...data.history]){
  if(row.building_id!==null&&buildings.get(row.building_id)?.provider!==row.provider)throw Error('Invalid building join');
  if(row.room_type_id!=null){const room=rooms.get(row.room_type_id);if(!room||room.building_id!==row.building_id)throw Error('Invalid room join');}
 }
 for(const row of data.listings){const monitor=monitors.get(row.monitor_id);if(row.current_available&&!monitor)throw Error('Missing verified monitor');if(monitor)validateCurrentAvailabilityV0(row,monitor);}
 return data;
}
// Only the deployment owner may configure a canonical HTTPS portal.
export function validateSubscriptionPortal(value){
 if(value==null||value==='')return null;
 if(typeof value!=='string'||!value.startsWith('https://'))throw Error('Subscription portal must be canonical HTTPS /subscriptions');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||value!==url.origin+'/subscriptions')throw Error('Subscription portal must be canonical HTTPS /subscriptions');
 return url.href;
}
export function createWebsiteClient({fetcher=globalThis.fetch,readLive=async()=> (await import('./v0-client.js')).readV0(),location=globalThis.location}={}){
 const json=async url=>{const r=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Data request failed: '+r.status);return r.json();};
 return {
  async readCatalog(){
   const data=await json(new URL('../website/catalog.json',import.meta.url));
   if(data?.catalogVersion!=='1'||data.contractVersion!=='0'||!Array.isArray(data.buildings)||!Array.isArray(data.providers)||!data.profiles)throw Error('Invalid housing catalog');
   data.buildings.forEach(b=>validateV0('Building',b));return data;
  },
  async readCatalogFacts(base){
   const config=await json(new URL('../website/config.json',import.meta.url));
   if(config.catalogFactsEndpoint!=='/api/catalog-facts'||location?.protocol==='chrome-extension:')return base;
   const url=new URL(config.catalogFactsEndpoint,location?.href);
   return mergeCatalogFacts(base,await json(url));
  },
  async readCatalogFactsWithStatus(base,{cached=null,now=Date.now()}={}){
   // A cache contains only previously received public fact snapshots. Re-run the
   // complete canonical-source, field, and date validation before displaying it.
   // Successful endpoint responses are authoritative (including withdrawals).
   const useCached=()=>{
    try{
     if(!cached||!Number.isFinite(cached.receivedAt)||cached.receivedAt>now||now-cached.receivedAt>30*86400000)return null;
     const catalog=mergeCatalogFacts(base,cached.snapshot,now);
     if(JSON.stringify(catalog)===JSON.stringify(base))return null;
     return {catalog,cache:cached,status:'stale',receivedAt:cached.receivedAt};
    }catch{return null;}
   };
   try{
    const config=await json(new URL('../website/config.json',import.meta.url));
    if(config.catalogFactsEndpoint!=='/api/catalog-facts'||location?.protocol==='chrome-extension:')return {catalog:base,cache:null,status:'disabled',receivedAt:null};
    const url=new URL(config.catalogFactsEndpoint,location?.href);
    const snapshot=await json(url),catalog=mergeCatalogFacts(base,snapshot,now);
    if(JSON.stringify(catalog)===JSON.stringify(base))return {catalog:base,cache:null,status:'empty',receivedAt:now};
    return {catalog,cache:{snapshot,receivedAt:now},status:'fresh',receivedAt:now};
   }catch{return useCached()||{catalog:base,cache:null,status:'unavailable',receivedAt:null};}
  },
  async readSubscriptionPortal(){
   const config=await json(new URL('../website/config.json',import.meta.url));
   return validateSubscriptionPortal(config.subscriptionPortal);
  },
  async readLocalStatus(){
   if(location?.protocol!=='chrome-extension:'||location.pathname!=='/index.html'||
      !location.hostname||location.hostname!==globalThis.chrome?.runtime?.id||globalThis.top!==globalThis.self)return null;
   const config=await json(new URL('../website/config.json',import.meta.url));
   if(config.allowLocalExtension===false||config.v0Endpoint)return null;
   const status=await globalThis.chrome.runtime.sendMessage({type:'monitoring-status'});
   return Array.isArray(status?.rows)?status:null;
  },
  async readLive(){
   // Optional deployment-owned endpoint must supply V0, not the raw cloud API.
   const config=await json(new URL('../website/config.json',import.meta.url));
   if(config.v0Endpoint){
    const url=new URL(config.v0Endpoint,location?.href||import.meta.url);
    if(url.username||url.password||url.hash||url.search||(url.protocol!=='https:'&&url.origin!==location?.origin))throw Error('Remote V0 endpoint must use HTTPS');
    return validateSnapshot(await json(url));
   }
   // Only the bundled index can read this extension's private stream.
   if(config.allowLocalExtension!==false&&location?.protocol==='chrome-extension:'&&
      location.pathname==='/index.html'&&location.hostname&&location.hostname===globalThis.chrome?.runtime?.id)
    return validateSnapshot(await readLive());
   if(config.allowLocalExtension===false||location?.origin!=='http://127.0.0.1:8765'||!['/','/gis.html','/dashboard.html'].includes(location?.pathname))throw Error('Live monitoring unavailable: no public V0 endpoint configured');
   return validateSnapshot(await readLive());
  }
 };
}
// Time can pass after a valid snapshot was read. Never keep advertising expired rows.
export function freshMonitor(m,now=Date.now()){
 if(!m)return false;
 return ['last_checked','last_success','evaluated_at'].every(key=>{
  const age=now-Date.parse(m[key]);return Number.isFinite(age)&&age>=0&&age<=m.freshness_threshold_ms;
 });
}
export function buildingAvailability(snapshot,buildingId,now=Date.now()){
 if(!snapshot)return {kind:'disconnected',listings:[]};
 const monitors=snapshot.monitorStatus.filter(m=>m.building_id===buildingId);
 const listings=snapshot.listings.filter(l=>l.building_id===buildingId);
 if(!monitors.length)return {kind:'unavailable',listings:[]};
 if(monitors.some(m=>m.status!=='VERIFIED'||!freshMonitor(m,now)))return {kind:'unverified',listings:[]};
 const verified=listings.filter(l=>l.current_available&&l.observation_fresh&&now-Date.parse(l.observed_at)>=0&&now-Date.parse(l.observed_at)<=monitors.find(m=>m.monitor_id===l.monitor_id)?.freshness_threshold_ms);
 // V0 does not provide full-response coverage; an empty list cannot prove no inventory.
 return {kind:verified.length?'available':'noConfirmed',listings:verified};
}

// Keep catalog facts and their provenance together. Partial live streams must not
// remove static buildings or replace their facts with differently dated values.
export function websiteBuildings(catalog,snapshot){
 const rows=new Map((catalog?.buildings||[]).map(b=>[b.building_id,b]));
 for(const building of snapshot?.buildings||[])if(!rows.has(building.building_id))rows.set(building.building_id,building);
 return [...rows.values()];
}
