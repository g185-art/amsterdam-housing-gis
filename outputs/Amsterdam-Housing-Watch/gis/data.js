import {TARGETS} from '../providers/registry.js';
import {SITES,ACTIVE_SITES} from '../config.js';
import {joinBuildingObservations,PROVIDERS} from './registry.js';
import {propertyFor,CENTRUM} from './properties.js';
import {distanceMeters,pointGeometry,insideRadius,pricePerSquareMetre} from './spatial.js';
export function providerHealth(state,provider,now) {
  if(state.settings?.targetIds&&!state.settings.targetIds.includes(provider))state={...state,enabled:false};
  const health=state.sites?.[provider] || {},threshold=Math.max(180000,(state.settings?.interval || 60)*2500);
  const recent=health.lastGood>=(health.sessionStart||0)&&Number.isFinite(health.lastGood)&&now-health.lastGood>=0&&now-health.lastGood<=threshold;
  return {provider,status:!state.enabled?'stopped':health.paused||health.failures||health.historyError||health.diagnostics&&!health.diagnostics.status.startsWith('monitor_ok_')?'attention':!recent?'stale':Object.values(health.plans || {}).some(p=>p.status==='unknown')?'partial':'healthy',
    diagnostics:health.diagnostics || null,last_meaningful_change:health.lastMeaningfulChange || null,last_checked:health.lastChecked || null,last_good:health.lastGood || null,threshold,history_error:health.historyError || null};
}
/** A spatial read model: join geography at read time, never mutate observed history. */
export function buildGISData({histories={},properties=[],state={},errors={},now=Date.now(),sourceMode='extension'}) {
  const features=[],unlocated=[],health={};
  for(const provider of Object.keys(SITES))health[provider]=providerHealth(ACTIVE_SITES[provider]?state:{...state,enabled:false},provider,now);
  for(const [provider,history] of Object.entries(histories)) {
    for(const record of Object.values(history?.listings || {})) {
      const l=record?.listing;
      if(!l || (l.monitor_id || l.provider)!==provider)continue;
      const p=propertyFor(l,properties),geo=p?.geocode;
      const ownGeometry=pointGeometry(l),geoOK=geo?.status==='ok'&&pointGeometry(geo);
      const point=ownGeometry?l:geoOK?geo:null;
      const observedAt=Date.parse(l.last_seen),h=health[provider];
      const fresh=TARGETS[provider]?.status!=='experimental' && h?.status==='healthy' && !errors[provider] && Number.isFinite(observedAt) && observedAt>=(state.sites?.[provider]?.sessionStart||0) && now-observedAt>=0 && now-observedAt<=h.threshold && !record.uncertain_since;
      const current=!!fresh && l.availability_status==='available';
      const latestEpisode=record.episodes?.at(-1);
      const item={...l,building:p?.name||l.building,property_id:p?.id || null,building_id:p?.id || null,address:l.address || p?.address || null,
        latitude:point?.latitude ?? null,longitude:point?.longitude ?? null,
        location_precision:ownGeometry?'listing_coordinate':point?p?.location_precision:null,
        coordinate_source:ownGeometry?'listing':geoOK?geo.source:null,
        coordinate_source_id:ownGeometry?null:geoOK?geo.source_id:null,
        geocoded_at:ownGeometry?null:geoOK?geo.geocoded_at:null,
        address_source:p?.address_source || null,
        current_available:current,observation_fresh:!!fresh,
        distance_to_centrum_m:distanceMeters(point,CENTRUM),price_per_m2:pricePerSquareMetre(l),
        observed_appearances:record.episodes?.length || 0,
        latest_episode:latestEpisode || null,
        recent_events:(history.events || []).filter(e=>e.listing_id===l.listing_id).slice(-5)};
      const geometry=pointGeometry(point);
      if(geometry)features.push({type:'Feature',id:l.listing_id,geometry,properties:item});else unlocated.push(item);
    }
  }
  return {type:'FeatureCollection',schema_version:1,features,unlocated,health,errors,source_mode:sourceMode,
    generated_at:new Date(now).toISOString(),properties:joinBuildingObservations(properties,[...features,...unlocated.map(p=>({properties:p}))],health)};
}
export function filterFeatures(data,{providers=PROVIDERS.map(p=>p.id),radiusKm=10,currentOnly=true,maxRent=null}={}) {
  return data.features.filter(f=>{
    const p=f.properties;
    if(!providers.includes(p.provider)||currentOnly&&!p.current_available)return false;
    if(!insideRadius(p,CENTRUM,radiusKm))return false;
    // A range is accepted only when its whole upper end fits; missing rent fails a price filter.
    const upper=Number.isFinite(p.rent)?p.rent:p.rent_max;
    if(maxRent!==null&&(!Number.isFinite(upper)||upper>maxRent))return false;
    return true;
  });
}
export function featureCollection(features) {return {type:'FeatureCollection',features};}
