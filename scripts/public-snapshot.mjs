// One public stream. Read a real, fresh local export and independently compare
// it with the dedicated extension. No arbitrary file-to-KV publishing command.
import {publicView} from '../edge/shared-v0.mjs';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync} from 'node:fs';
import {sanitizeSnapshot} from './snapshot-service.mjs';
import {freshMonitor} from '../outputs/Amsterdam-Housing-Watch/model/website-client.js';
import {TARGETS} from '../outputs/Amsterdam-Housing-Watch/providers/registry.js';
const target=TARGETS.domain;
const building=JSON.parse(readFileSync(new URL('../outputs/Amsterdam-Housing-Watch/website/catalog.json',import.meta.url))).buildings.find(b=>b.building_id===target.building_id);
export const cadence=120000;
function check(ok){if(!ok)throw Error('Unconfirmed public observation');}
export function projectPublic(envelope,live,now=Date.now()){
 const data=sanitizeSnapshot(envelope.snapshot),source=sanitizeSnapshot(live);
 const m=data.monitorStatus.find(x=>x.monitor_id===target.id);
 const current=source.monitorStatus.find(x=>x.monitor_id===target.id);
 const at=Date.parse(m?.last_success),received=Date.parse(envelope.exportedAt);
 check(m&&current&&m.status==='VERIFIED'&&current.status==='VERIFIED'&&
  m.source_url===target.applicationUrl&&m.provider===target.provider&&m.building_id===building.building_id&&
  current.last_success===m.last_success&&current.last_checked===m.last_checked&&
  m.freshness_threshold_ms===300000&&freshMonitor(m,now)&&freshMonitor(current,now)&&
  received<=now&&received>=at&&now-at<cadence&&now-Date.parse(m.last_checked)<cadence);
 check(isDeepStrictEqual(data.listings,source.listings)&&isDeepStrictEqual(data.roomTypes,source.roomTypes));
 const listings=[],roomTypes=[];
 for(const row of data.listings){
  check(row.monitor_id===target.id&&row.provider===target.provider&&row.building_id===building.building_id);
  if(row.entity_type!=='floorplan'||!row.observation_fresh)continue;
  const room=data.roomTypes.find(x=>x.room_type_id===row.room_type_id);
  check(room&&/^\d+$/.test(row.source_id)&&room.source_id===row.source_id&&
   row.listing_id==='domain:floorplan:id:'+row.source_id&&row.currency==='EUR'&&
   /^[\p{L}\d ().,+&/-]{1,120}$/u.test(room.name)&&!/fixture|synthetic|credential|password|cookie|token/i.test(room.name));
  const age=at-Date.parse(row.observed_at);
  check(age>=0&&age<30000&&['available','unavailable'].includes(row.availability_status)&&
    row.current_available===(row.availability_status==='available'));
  if(row.current_available)check(data.listings.some(unit=>unit.entity_type==='unit'&&unit.current_available&&
   unit.room_type_id===row.room_type_id&&unit.observed_at===row.observed_at));
  roomTypes.push(room);
  listings.push({...row,provider_listing_id:null,academic_term_id:null,rent_raw:'',source_values:{},projection_issues:[],
   booking_url:target.applicationUrl,original_listing_url:target.applicationUrl});
 }
 check(listings.length>0);
 return publicView({contractVersion:'0',buildings:[building],roomTypes,listings,
  monitorStatus:[{...m,reason:null}],history:[]},now);
}
export function withdraw(snapshot){
 const revoked=structuredClone(snapshot);
 revoked.monitorStatus[0].status='ERROR';
 for(const row of revoked.listings){row.current_available=false;row.observation_fresh=false;}
 return publicView(revoked);
}
export function shouldWrite(last,now,stamp){
 return Number.isFinite(stamp)&&stamp>last.observed&&now-last.attempt>=cadence;
}
