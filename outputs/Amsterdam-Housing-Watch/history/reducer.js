import {dayOf,retainDay,marketFields} from './retention.js';
import '../model/listing.js';
import {EVENT_TYPES as E, eventRecord} from './events.js';
export function emptyHistory(provider) {
  return {schema_version:1,provider,revision:0,next_event_sequence:1,listings:{},events:[],
    coverage:[],last_observed_at:null,started_at:null};
}
const view=listing=>Object.fromEntries(marketFields.map(field=>[field,listing[field]]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const priceView=l=>({rent:l.rent,rent_min:l.rent_min,rent_max:l.rent_max,service_cost:l.service_cost});
/** Pure reducer. Missing entries never imply removals: the current source is a
 * partial floorplan page. An explicit unavailable observation closes an episode.
 * Failed/unknown samples preserve confirmed state and introduce uncertainty. */
export function reduceObservation(previous, observation) {
  if(previous.schema_version!==1 || previous.provider!==observation.provider) throw new Error('History schema/provider mismatch');
  const at=new Date(observation.observed_at).toISOString();
  // Serial order is owned by the background; stale/replayed batches are ignored.
  if(previous.last_observed_at && at<=previous.last_observed_at) return {state:previous,events:[]};
  if(!previous.retentionDay)return reduceBatch(previous,observation,at);
  const day=dayOf(at);
  if(day<previous.retentionDay)return {state:previous,events:[]};
  const current=retainDay(previous,day);
  const {baseline,...visible}=current;
  const result=reduceBatch({...visible,listings:{...baseline,...visible.listings}},observation,at);
  result.state.baseline={};
  for(const id of Object.keys(baseline)){
    const record=result.state.listings[id];
    if(record.listing.last_seen!==at){
      result.state.baseline[id]=record;
      delete result.state.listings[id];
    }
  }
  return result;
}
function reduceBatch(previous,observation,at){
  const rows=[...(observation.listings || [])];
  if(!observation.error)for(const record of Object.values(previous.listings)){
    const old=record.listing;
    if(old.entity_type==='unit'&&(observation.complete_unit_types || []).includes(old.room_type_id)&&!rows.some(l=>l.listing_id===old.listing_id))
      rows.push({...old,availability_status:'unavailable',observed_at:at,checked_at:at,evidence:'Absent from a successfully observed complete room-type response'});
  }
  const ids=new Set();
  for(const row of rows) {
    globalThis.HousingListing.validate(row);
    if((row.monitor_id || row.provider)!==previous.provider || row.observed_at!==at || ids.has(row.listing_id)) throw new Error('Mixed or duplicate listing batch');
    ids.add(row.listing_id);
  }
  const state=structuredClone(previous), emitted=[];
  state.started_at ||= at; state.last_observed_at=at; state.revision++;
  const status=observation.error ? 'error' : rows.some(r=>r.availability_status==='unknown') ? 'partial' : 'ok';
  const last=state.coverage.at(-1);
  // Compress consecutive identical health records, not different market states.
  // A long unobserved gap starts a new segment even when status stays healthy.
  const gap=observation.gap===true || (!last && previous.lastSampleBeforeDay && Date.parse(at)-Date.parse(previous.lastSampleBeforeDay)>(observation.max_gap_ms || 180000)) || !!(last && Date.parse(at)-Date.parse(last.last_at) > (observation.max_gap_ms || 180000));
  if(last && last.status===status && last.error===(observation.error || null) && !gap) {last.last_at=at;last.samples++;}
  else state.coverage.push({first_at:at,last_at:at,samples:1,status,error:observation.error || null,gap_before:!!gap});
  const emit=(type,listing,before,after)=>{
    const event=eventRecord(state.next_event_sequence++,type,listing,at,before,after);
    state.events.push(event);emitted.push(event);
  };
  for(const record of Object.values(state.listings)) {
    if(observation.track_catalog && !observation.error && !ids.has(record.listing.listing_id) && !record.source_missing_since){
      record.source_missing_since=at;emit(E.SOURCE_ENTRY_MISSING,record.listing,'observed','not_in_current_response');
    }
    if(observation.error || gap || !ids.has(record.listing.listing_id)) {
      record.uncertain_since ||= at;
      const open=record.episodes.at(-1);if(open && !open.closed_at) open.has_observation_gap=true;
    }
  }
  for(const incoming of rows) {
    const id=incoming.listing_id;
    let record=state.listings[id];
    const hasPrevious=!!record;
    if(!record) {
      record=state.listings[id]={listing:{...incoming,first_seen:at,last_seen:at},
        last_confirmed_status:null,last_confirmed_at:null,ever_available:false,
        uncertain_since:null,episodes:[],versions:[]};
      if(observation.track_catalog&&incoming.entity_type!=='unit'&&!Object.values(previous.listings).some(r=>r.listing.room_type_id===incoming.room_type_id))emit(E.ROOM_TYPE_DISCOVERED,incoming,null,incoming.room_type);
    }
    record.source_missing_since=null;
    const old=record.listing, next={...incoming,first_seen:old.first_seen,last_seen:at};
    const seenUnits=record.seen_provider_listing_ids ||= [];
    if(observation.track_catalog && record.last_confirmed_status==='available' && hasPrevious && next.availability_status==='available' && next.provider_listing_id && !seenUnits.includes(next.provider_listing_id))
      emit(E.NEW_LISTING,next,{provider_listing_id:old.provider_listing_id || null},{provider_listing_id:next.provider_listing_id});
    if(next.provider_listing_id && !seenUnits.includes(next.provider_listing_id))seenUnits.push(next.provider_listing_id);
    const beforePrice=priceView(old), afterPrice=priceView(next);
    if(hasPrevious && Object.keys(beforePrice).some(key=>beforePrice[key]!==null && afterPrice[key]!==null && beforePrice[key]!==afterPrice[key])) emit(E.PRICE_CHANGED,next,beforePrice,afterPrice);
    if(old.available_date!==null && next.available_date!==null && old.available_date!==next.available_date) emit(E.AVAILABILITY_DATE_CHANGED,next,old.available_date,next.available_date);
    if(hasPrevious&&old.booking_url&&next.booking_url&&old.booking_url!==next.booking_url)emit(E.BOOKING_URL_CHANGED,next,old.booking_url,next.booking_url);
    const current=next.availability_status;
    if(current==='unknown') {
      record.uncertain_since ||= at;
      const open=record.episodes.at(-1);if(open && !open.closed_at) open.has_observation_gap=true;
    } else {
      if(current==='available' && record.last_confirmed_status!=='available') {
        emit(record.ever_available ? E.LISTING_RETURNED : E.NEW_LISTING,next,record.last_confirmed_status,current);
        record.episodes.push({opened_at:at,last_available_at:at,closed_at:null,
          observed_duration_ms:null,has_observation_gap:!!record.uncertain_since,
          start_is_left_censored:record.last_confirmed_status===null,
          previous_unavailable_at:record.last_confirmed_status==='unavailable' ? record.last_confirmed_at : null});
        record.ever_available=true;
      }
      const episode=record.episodes.at(-1);
      if(current==='available' && episode && !episode.closed_at) episode.last_available_at=at;
      if(current==='unavailable' && record.last_confirmed_status==='available') {
        emit(E.LISTING_REMOVED,next,'available','unavailable');
        episode.closed_at=at;
        episode.observed_duration_ms=Date.parse(episode.last_available_at)-Date.parse(episode.opened_at);
        // Actual disappearance lies after last_available_at and no later than closed_at.
      }
      record.last_confirmed_status=current;record.last_confirmed_at=at;record.uncertain_since=null;
    }
    const snapshot=view(next), version=record.versions.at(-1);
    if(version && same(version.values,snapshot) && !gap && !observation.error) {version.last_at=at;version.samples++;}
    else record.versions.push({first_at:at,last_at:at,samples:1,values:snapshot});
    next.first_seen_at=next.first_seen;next.last_seen_at=at;
    next.last_changed_at=!same(view(old),snapshot)||!old.last_changed_at?at:old.last_changed_at;
    record.listing=next;
  }
  return {state,events:emitted};
}
