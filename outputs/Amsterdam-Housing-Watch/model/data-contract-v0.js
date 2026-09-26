// Housing Data Contract V0 frozen interface. Pure consumer definitions, not a second writer.
// Existing schema_version:1 storage and provider adapters remain unchanged.
export const CONTRACT_VERSION = '0';
export const CONTRACT_STATUS = 'frozen';
export const MONITOR_TRUST_STATES = Object.freeze(['VERIFIED','EXPERIMENTAL','ERROR','OFFLINE']);
export const ENTITIES = {
  "Building": {
    "contract_version": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Consumer contract version; independent of persisted schema_version=1.",
      "source": "V0 projection",
      "example": "0",
      "enum": [
        "0"
      ]
    },
    "building_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Stable registry ID; never derive from displayed name.",
      "source": "processed buildings.id",
      "example": "domain-south-east"
    },
    "name": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Official/display building name.",
      "source": "processed buildings.name",
      "example": "OurDomain Amsterdam South East"
    },
    "provider": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Provider brand ID, not monitor target ID.",
      "source": "processed buildings.provider",
      "example": "domain"
    },
    "city": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Recorded city; not inferred from coordinates.",
      "source": "processed buildings.city",
      "example": "Amsterdam"
    },
    "address": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Recorded address.",
      "source": "processed buildings.address",
      "example": null
    },
    "latitude": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "WGS84 latitude; paired with longitude.",
      "source": "processed buildings.latitude",
      "example": null
    },
    "longitude": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "WGS84 longitude; GeoJSON order is [longitude, latitude].",
      "source": "processed buildings.longitude",
      "example": null
    },
    "location_precision": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Recorded coordinate precision, not a unit location.",
      "source": "processed buildings.location_precision",
      "example": null
    },
    "coordinate_source": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Recorded geocoding source.",
      "source": "processed buildings.coordinate_source",
      "example": null
    },
    "source_url": {
      "type": "url",
      "nullable": true,
      "required": true,
      "description": "Recorded property source; may be general, not fact-specific proof.",
      "source": "processed buildings.source_url",
      "example": null
    },
    "application_url": {
      "type": "url",
      "nullable": true,
      "required": true,
      "description": "Recorded official application link; null if no verified route.",
      "source": "processed buildings.application_url",
      "example": null
    },
    "student_only": {
      "type": "boolean",
      "nullable": true,
      "required": true,
      "description": "True student-only, false explicitly mixed, null unknown.",
      "source": "processed buildings.student_only",
      "example": null
    },
    "eligibility": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Recorded eligibility text, not a decision on an applicant.",
      "source": "processed buildings.eligibility",
      "example": null
    },
    "eligibility_source": {
      "type": "url",
      "nullable": true,
      "required": true,
      "description": "Source for eligibility statement.",
      "source": "processed buildings.eligibility_source",
      "example": null
    },
    "rent_min": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Static documented lower bound; not current inventory rent.",
      "source": "processed buildings.rent_min",
      "example": null
    },
    "rent_max": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Static documented upper bound; null for starting-price-only evidence.",
      "source": "processed buildings.rent_max",
      "example": null
    }
  },
  "RoomType": {
    "contract_version": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Consumer contract version; independent of persisted schema_version=1.",
      "source": "V0 projection",
      "example": "0",
      "enum": [
        "0"
      ]
    },
    "room_type_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Globally scoped V0 identity, generated only by roomTypeIdV0.",
      "source": "derived from building + raw type ID or normalized name",
      "example": "domain-south-east:room-type:id:1101569"
    },
    "building_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Owning Building; required to disambiguate raw type IDs.",
      "source": "normalized listing building_id / reviewed legacy mapping",
      "example": "domain-south-east"
    },
    "provider": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Provider brand ID.",
      "source": "TARGETS[target].provider",
      "example": "domain"
    },
    "source_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Raw provider room-type ID; not SE type-plus-term source_id.",
      "source": "normalized listing.room_type_id",
      "example": "1101569"
    },
    "identity_basis": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Whether identity depends on native ID or unstable name fallback.",
      "source": "derived",
      "example": "provider_room_type_id",
      "enum": [
        "provider_room_type_id",
        "normalized_room_type_name"
      ]
    },
    "name": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Observed type label; display name can change with same native ID.",
      "source": "normalized listing.room_type_name or room_type",
      "example": "Standard Studio"
    }
  },
  "MonitorStatus": {
    "contract_version": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Consumer contract version; independent of persisted schema_version=1.",
      "source": "V0 projection",
      "example": "0",
      "enum": [
        "0"
      ]
    },
    "monitor_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Stable target ID, one status per target.",
      "source": "TARGETS key",
      "example": "domain"
    },
    "building_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Building monitored by this target.",
      "source": "TARGETS.building_id",
      "example": "domain-south-east"
    },
    "provider": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Provider brand ID.",
      "source": "TARGETS.provider",
      "example": "domain"
    },
    "status": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Operational trust state, never housing availability.",
      "source": "conservative projection of live monitor state",
      "example": "OFFLINE",
      "enum": [
        "VERIFIED",
        "EXPERIMENTAL",
        "ERROR",
        "OFFLINE"
      ]
    },
    "last_checked": {
      "type": "timestamp",
      "nullable": true,
      "required": true,
      "description": "Last attempted observation, converted from lastChecked milliseconds.",
      "source": "state.sites[target].lastChecked",
      "example": null
    },
    "last_success": {
      "type": "timestamp",
      "nullable": true,
      "required": true,
      "description": "Last successfully parsed observation, not necessarily verified availability.",
      "source": "state.sites[target].lastGood",
      "example": null
    },
    "evaluated_at": {
      "type": "timestamp",
      "nullable": false,
      "required": true,
      "description": "Clock at which freshness and trust were evaluated.",
      "source": "projection clock",
      "example": "2026-09-26T00:00:00.000Z"
    },
    "freshness_threshold_ms": {
      "type": "integer",
      "nullable": false,
      "required": true,
      "description": "Maximum sample age; max(180000, configured interval seconds * 2500).",
      "source": "existing monitor/GIS freshness rule",
      "example": 180000
    },
    "reason": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Human-readable failure/offline/unverified explanation; not a new enum.",
      "source": "diagnostics/status/historyError or projection explanation",
      "example": "Monitoring stopped"
    },
    "source_url": {
      "type": "url",
      "nullable": false,
      "required": true,
      "description": "Official observation target page.",
      "source": "TARGETS.applicationUrl",
      "example": "https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx"
    }
  },
  "Listing": {
    "contract_version": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Consumer contract version; independent of persisted schema_version=1.",
      "source": "V0 projection",
      "example": "0",
      "enum": [
        "0"
      ]
    },
    "listing_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Existing stored opaque ID; preserved verbatim, never reconstructed by consumers.",
      "source": "normalized listing.listing_id",
      "example": "domain:floorplan:id:1101569"
    },
    "monitor_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Storage/observation target owning this listing.",
      "source": "listing.monitor_id or validated legacy partition",
      "example": "domain"
    },
    "building_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Owning Building; unresolved legacy records must be reported, not guessed.",
      "source": "listing.building_id or reviewed mapping",
      "example": "domain-south-east"
    },
    "provider": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Provider brand ID.",
      "source": "TARGETS[monitor_id].provider",
      "example": "domain"
    },
    "room_type_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "V0 RoomType reference; null if unit parent cannot be established.",
      "source": "roomTypeIdV0 using parent room-type identity",
      "example": "domain-south-east:room-type:id:1101569"
    },
    "entity_type": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "floorplan is aggregate or advertisement; unit requires observed native identity.",
      "source": "listing.entity_type",
      "example": "floorplan",
      "enum": [
        "floorplan",
        "unit"
      ]
    },
    "unit_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Observed provider unit identifier only; always null for floorplans.",
      "source": "listing.unit_id",
      "example": null
    },
    "source_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Preserved raw observed entity ID, including SE type_term where supplied.",
      "source": "listing.source_id",
      "example": "1101569"
    },
    "provider_listing_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Raw provider advertisement/unit ID, not proof of a physical room number.",
      "source": "listing.provider_listing_id",
      "example": null
    },
    "academic_term_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "SE academic term; never folded into RoomType identity.",
      "source": "listing.academic_term_id",
      "example": null
    },
    "availability_status": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Last observed state; not a promise of current bookability.",
      "source": "listing.availability_status",
      "example": "unknown",
      "enum": [
        "available",
        "unavailable",
        "unknown"
      ]
    },
    "observation_fresh": {
      "type": "boolean",
      "nullable": false,
      "required": true,
      "description": "Recent, healthy observation with no history/read uncertainty.",
      "source": "consumer projection",
      "example": false
    },
    "current_available": {
      "type": "boolean",
      "nullable": false,
      "required": true,
      "description": "True only when fresh, explicit available AND monitor trust VERIFIED.",
      "source": "consumer projection",
      "example": false
    },
    "rent": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Exact observed monthly EUR price only; no range midpoint or starting price.",
      "source": "listing.rent",
      "example": null
    },
    "rent_min": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Observed lower bound; can be a starting price.",
      "source": "listing.rent_min",
      "example": null
    },
    "rent_max": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Observed upper bound; null when only a starting price exists.",
      "source": "listing.rent_max",
      "example": null
    },
    "rent_raw": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Original price text; empty string means no label observed.",
      "source": "listing.rent_raw",
      "example": ""
    },
    "currency": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Only EUR supported by current parser.",
      "source": "listing.currency",
      "example": "EUR",
      "enum": [
        "EUR"
      ]
    },
    "rent_basis": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Preserved price provenance label; see documented current misclassification.",
      "source": "listing.rent_basis",
      "example": "advertised_floorplan",
      "enum": [
        "advertised_floorplan",
        "advertised_starting_price",
        "observed_unit"
      ]
    },
    "service_cost": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Explicit separate cost, never assumed included or zero.",
      "source": "listing.service_cost",
      "example": null
    },
    "surface_area": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Exact m² only; ranges retain unknown exact area.",
      "source": "listing.surface_area",
      "example": null
    },
    "size_min_m2": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Observed lower area bound.",
      "source": "listing.size_min_m2",
      "example": null
    },
    "size_max_m2": {
      "type": "number",
      "nullable": true,
      "required": true,
      "description": "Observed upper area bound.",
      "source": "listing.size_max_m2",
      "example": null
    },
    "available_date": {
      "type": "date",
      "nullable": true,
      "required": true,
      "description": "Explicit availability date, never inferred from SE contract start.",
      "source": "listing.available_date",
      "example": null
    },
    "contract_start": {
      "type": "date",
      "nullable": true,
      "required": true,
      "description": "Explicit contract start, distinct from availability.",
      "source": "listing.contract_start",
      "example": null
    },
    "observed_at": {
      "type": "timestamp",
      "nullable": false,
      "required": true,
      "description": "Time this source observation was collected.",
      "source": "listing.observed_at",
      "example": "2026-09-26T00:00:00.000Z"
    },
    "first_seen": {
      "type": "timestamp",
      "nullable": true,
      "required": true,
      "description": "First observed locally; null before history reducer, not publication date.",
      "source": "history record listing.first_seen",
      "example": null
    },
    "last_seen": {
      "type": "timestamp",
      "nullable": true,
      "required": true,
      "description": "Most recent observation of this record; not last successful target check.",
      "source": "history record listing.last_seen",
      "example": null
    },
    "original_listing_url": {
      "type": "url",
      "nullable": false,
      "required": true,
      "description": "Recorded source URL, possibly a floorplan page rather than a unit page.",
      "source": "listing.original_listing_url",
      "example": "https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx"
    },
    "booking_url": {
      "type": "url",
      "nullable": true,
      "required": true,
      "description": "Observed official application/navigation URL; does not submit anything.",
      "source": "listing.booking_url",
      "example": null
    }
  },
  "HistoryEvent": {
    "contract_version": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Consumer contract version; independent of persisted schema_version=1.",
      "source": "V0 projection",
      "example": "0",
      "enum": [
        "0"
      ]
    },
    "event_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Existing target:sequence ID; unique only within a retained target history stream.",
      "source": "history event.event_id",
      "example": "domain:1"
    },
    "sequence": {
      "type": "integer",
      "nullable": false,
      "required": true,
      "description": "Positive monotonically allocated target-history sequence.",
      "source": "history event.sequence",
      "example": 1
    },
    "type": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Meaningful observed change type.",
      "source": "history event.type",
      "example": "NEW_LISTING",
      "enum": [
        "BOOKING_URL_CHANGED",
        "ROOM_TYPE_DISCOVERED",
        "SOURCE_ENTRY_MISSING",
        "NEW_LISTING",
        "LISTING_REMOVED",
        "PRICE_CHANGED",
        "AVAILABILITY_DATE_CHANGED",
        "LISTING_RETURNED"
      ]
    },
    "monitor_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Target/storage partition; required for brand disambiguation.",
      "source": "history partition key",
      "example": "domain"
    },
    "provider": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Provider brand ID.",
      "source": "TARGETS[monitor_id].provider",
      "example": "domain"
    },
    "building_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "Related building from retained listing; null when no reliable join exists.",
      "source": "history listing join",
      "example": null
    },
    "room_type_id": {
      "type": "string",
      "nullable": true,
      "required": true,
      "description": "V0 RoomType reference, not a raw provider type ID.",
      "source": "history listing join",
      "example": null
    },
    "listing_id": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Existing related Listing ID even if no current row remains.",
      "source": "history event.listing_id",
      "example": "domain:floorplan:id:1101569"
    },
    "entity_type": {
      "type": "string",
      "nullable": false,
      "required": true,
      "description": "Observed granularity, not an assertion that a type is a unit.",
      "source": "history event.entity_type",
      "example": "floorplan",
      "enum": [
        "floorplan",
        "unit"
      ]
    },
    "observed_at": {
      "type": "timestamp",
      "nullable": false,
      "required": true,
      "description": "Observation that detected the change, not the real-world release time.",
      "source": "history event.observed_at",
      "example": "2026-09-26T00:00:00.000Z"
    },
    "before": {
      "type": "json",
      "nullable": true,
      "required": true,
      "description": "Type-dependent previous value, not a full Listing snapshot.",
      "source": "history event.before",
      "example": null
    },
    "after": {
      "type": "json",
      "nullable": true,
      "required": true,
      "description": "Type-dependent new value, not a full Listing snapshot.",
      "source": "history event.after",
      "example": "available"
    },
    "source_url": {
      "type": "url",
      "nullable": true,
      "required": true,
      "description": "Source captured with event only; old events did not persist it, so null.",
      "source": "event-time source if present; otherwise null",
      "example": null
    }
  }
};

for (const entity of ['Listing','HistoryEvent']) {
 ENTITIES[entity].source_values={type:'json',required:false,nullable:false,description:'Whitelisted original source values, not an arbitrary storage dump.',source:'retained listing/event',example:{}};
}
ENTITIES.Listing.projection_issues={type:'string_array',required:false,nullable:false,description:'Explicit alias conflicts, fallback identity and price-basis normalization notes.',source:'V0 projection',example:[]};
for (const fields of Object.values(ENTITIES)) {
 for (const field of Object.values(fields)) {if(field.enum)Object.freeze(field.enum);Object.freeze(field);}
 Object.freeze(fields);
}
Object.freeze(ENTITIES);

// A native type ID is scoped to its building; term IDs belong to Listing.
// Name fallback is stable only while the normalized name remains unchanged.
export function roomTypeIdV0(buildingId, sourceId, name) {
 if(typeof buildingId!=='string'||!buildingId.trim())throw Error('Missing building identity');
 const native=sourceId===null||sourceId===undefined||sourceId===''?null:String(sourceId);
 const label=typeof name==='string'?name.replace(/\s+/g,' ').trim().toLowerCase():'';
 if(!native&&!label)throw Error('Missing room-type identity');
 return `${buildingId}:room-type:${native?'id:':'name:'}${encodeURIComponent(native || label)}`;
}
function typed(value,type){
 if(type==='string_array')return Array.isArray(value)&&value.every(v=>typeof v==='string');
 if(type==='json')return value!==undefined && isJSON(value);
 if(type==='number'||type==='integer')return Number.isFinite(value)&&value>=0&&(type!=='integer'||Number.isInteger(value));
 if(type==='boolean')return typeof value==='boolean';
 if(typeof value!=='string')return false;
 if(type==='date')return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 if(type==='timestamp')return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
 if(type==='url'){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
 return true;
}
function isJSON(v){return v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||Array.isArray(v)&&v.every(isJSON)||v&&Object.getPrototypeOf(v)===Object.prototype&&Object.values(v).every(isJSON);}
export function validateV0(entity,value){
 const fields=ENTITIES[entity];if(!fields)throw Error('Unknown V0 entity');
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected object');
 for(const [key,field] of Object.entries(fields)){
  const v=Object.hasOwn(value,key)?value[key]:undefined;
  if(v===undefined){if(field.required)throw Error(`${entity}.${key} required`);continue;}
  if(v===null){if(!field.nullable)throw Error(`${entity}.${key} cannot be null`);continue;}
  // Coordinates can be negative, unlike money/area.
  const valid=['latitude','longitude'].includes(key)?Number.isFinite(v)&&Math.abs(v)<=(key==='latitude'?90:180):typed(v,field.type);
  if(!valid||field.enum&&!field.enum.includes(v))throw Error(`${entity}.${key} invalid`);
  if((key.endsWith('_id')||key==='provider'||key==='name')&&typeof v==='string'&&!v.trim())throw Error(`${entity}.${key} empty`);
 }
 if(entity==='Building'&&(value.latitude===null)!==(value.longitude===null))throw Error('Coordinates require a pair');
 if(entity==='RoomType'){
  if(value.identity_basis!==(value.source_id===null?'normalized_room_type_name':'provider_room_type_id'))throw Error('RoomType identity basis mismatch');
  if(value.room_type_id!==roomTypeIdV0(value.building_id,value.source_id,value.name))throw Error('RoomType ID mismatch');
 }
 if(entity==='Listing'){
  if(value.entity_type==='floorplan'&&value.unit_id!==null)throw Error('Floorplan cannot claim a unit');
  if(value.entity_type==='unit'&&value.unit_id===null)throw Error('Unit requires observed identity');
  if(value.current_available&&(!value.observation_fresh||value.availability_status!=='available'))throw Error('Unconfirmed current availability');
 }
 if(entity==='HistoryEvent'){
  if(value.sequence<1||!Number.isSafeInteger(value.sequence)||value.event_id!==`${value.monitor_id}:${value.sequence}`)throw Error('History identity mismatch');
  validateEventPayload(value);
 }
 if(entity==='MonitorStatus'&&value.freshness_threshold_ms<180000)throw Error('Invalid freshness threshold');
 if(entity==='MonitorStatus'&&value.status==='VERIFIED'){
  for(const key of ['last_checked','last_success']){
   const age=Date.parse(value.evaluated_at)-Date.parse(value[key]);
   if(!Number.isFinite(age)||age<0||age>value.freshness_threshold_ms)throw Error('VERIFIED requires fresh observations');
  }
 }
 for(const [a,b] of [['rent_min','rent_max'],['size_min_m2','size_max_m2']])if(value[a]!=null&&value[b]!=null&&value[a]>value[b])throw Error('Reversed range');
 return value;
}
function validateEventPayload(e){
 const {before:b,after:a,type}=e;
 const idObject=(v,nullable)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.hasOwn(v,'provider_listing_id')&&(nullable&&v.provider_listing_id===null||typeof v.provider_listing_id==='string'&&v.provider_listing_id.length>0);
 const price=v=>v&&typeof v==='object'&&['rent','rent_min','rent_max','service_cost'].every(k=>Object.hasOwn(v,k)&&(v[k]===null||typed(v[k],'number')));
 const valid=type==='NEW_LISTING'?(a==='available'&&(b===null||b==='unavailable')||idObject(b,true)&&idObject(a,false)):
  type==='LISTING_RETURNED'?b==='unavailable'&&a==='available':
  type==='LISTING_REMOVED'?b==='available'&&a==='unavailable':
  type==='PRICE_CHANGED'?price(b)&&price(a)&&['rent','rent_min','rent_max','service_cost'].some(k=>b[k]!==null&&a[k]!==null&&b[k]!==a[k]):
  type==='AVAILABILITY_DATE_CHANGED'?typed(b,'date')&&typed(a,'date')&&b!==a:
  type==='BOOKING_URL_CHANGED'?typed(b,'url')&&typed(a,'url')&&b!==a:
  type==='ROOM_TYPE_DISCOVERED'?b===null&&typeof a==='string'&&a.trim().length>0:
  type==='SOURCE_ENTRY_MISSING'?b==='observed'&&a==='not_in_current_response':false;
 if(!valid)throw Error('Invalid history event payload');
}
// Cross-entity rule; structural validation alone cannot verify source truth.
export function validateCurrentAvailabilityV0(listing,monitor){
 validateV0('Listing',listing);validateV0('MonitorStatus',monitor);
 if(listing.monitor_id!==monitor.monitor_id||listing.building_id!==monitor.building_id||listing.provider!==monitor.provider)throw Error('Monitor/listing mismatch');
 if(listing.current_available&&monitor.status!=='VERIFIED')throw Error('Current availability requires VERIFIED monitor');
 if(listing.current_available){
  const age=Date.parse(monitor.evaluated_at)-Date.parse(listing.observed_at);
  if(age<0||age>monitor.freshness_threshold_ms)throw Error('Current availability requires a recent observation');
 }
 return listing;
}
