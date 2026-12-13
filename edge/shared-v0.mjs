import catalog from '../outputs/Amsterdam-Housing-Watch/website/catalog.json' with {type:'json'};
import {ENTITIES} from '../outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js';
import {validateSnapshot,freshMonitor} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';

const id='domain-south-east',building=catalog.buildings.find(b=>b.building_id===id);
const rooms=new Map(catalog.profiles[id].catalogRooms.map(r=>[r.id.split(':').at(-1),r.name]));
const check=value=>{if(!value)throw Error('Invalid shared snapshot');};
function exact(row,type){
 check(Object.keys(row).every(k=>Object.hasOwn(ENTITIES[type],k)));
 check(row.building_id===id&&row.provider==='domain');
}
// Never echo an unrestricted KV payload. Public building and room text comes
// exclusively from the website's catalog. No private history or detail URLs.
export function publicView(data,now=Date.now()){
 validateSnapshot(data);
 check(Object.keys(data).length===6&&data.history.length===0&&data.buildings.length===1&&data.monitorStatus.length===1);
 const m=data.monitorStatus[0],names=new Map();
 exact(m,'MonitorStatus');
 check(m.monitor_id==='domain'&&m.source_url===building.application_url&&m.reason===null&&
  m.freshness_threshold_ms===300000&&['VERIFIED','ERROR'].includes(m.status));
 check(data.listings.length>0&&data.listings.length===data.roomTypes.length);
 for(const r of data.roomTypes){
  exact(r,'RoomType');
  check(rooms.get(r.source_id)===r.name);
  names.set(r.room_type_id,r.source_id);
 }
 for(const r of data.listings){
  exact(r,'Listing');
  check(r.entity_type==='floorplan'&&r.monitor_id===m.monitor_id&&r.source_id===names.get(r.room_type_id)&&
   r.listing_id==='domain:floorplan:id:'+r.source_id&&r.provider_listing_id===null&&r.academic_term_id===null&&
   r.original_listing_url===m.source_url&&r.booking_url===m.source_url&&r.rent_raw===''&&r.currency==='EUR'&&
   JSON.stringify(r.source_values)==='{}'&&r.projection_issues.length===0);
  const age=now-Date.parse(r.observed_at);
  if(m.status!=='VERIFIED'||!freshMonitor(m,now)||age<0||age>m.freshness_threshold_ms){
   r.current_available=false;r.observation_fresh=false;
  }
 }
 return {...data,buildings:[building]};
}
