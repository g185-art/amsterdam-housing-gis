/* Shared between classic content scripts and ES modules; no browser API dependency. */
(function(root) {
  'use strict';
  function price(raw, locale) {
    // Only accept unambiguous observed EUR labels; a range is never an exact rent.
    let text=String(raw || '').replace(/\s+/g,' ').trim().replace(/\s*\/MO$/i,'');
    if(locale==='nl-NL') text=text.replace(/-\s*to\s*/gi,'- ').replace(/(?<=\d)\.(?=\d{3}(?:\D|$))/g,'').replace(/(\d),(\d{2})(?=\D|$)/g,'$1.$2');
    const number='(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
    const match=text.match(new RegExp('^€\\s*('+number+')(?:\\s*[-–]\\s*€?\\s*('+number+'))?$'));
    if(!match) return {rent:null,rent_min:null,rent_max:null};
    const low=Number(match[1].replaceAll(',','')), high=match[2] ? Number(match[2].replaceAll(',','')) : low;
    if(high<low) return {rent:null,rent_min:null,rent_max:null};
    return {rent:match[2] ? null : low,rent_min:low,rent_max:high};
  }
  function validate(listing) {
    if(listing.schema_version!==1 || typeof listing.provider!=='string' || !/^[a-z][a-z0-9-]*$/.test(listing.provider)) throw new Error('Invalid listing provider/schema');
    if(typeof listing.listing_id!=='string' || !listing.listing_id.startsWith(listing.provider+':') || listing.listing_id.length>1000) throw new Error('Invalid listing identity');
    if(!['floorplan','unit'].includes(listing.entity_type) || !['available','unavailable','unknown'].includes(listing.availability_status)) throw new Error('Invalid listing state');
    for(const field of ['rent','rent_min','rent_max','service_cost','surface_area']) if(listing[field]!==null && (!Number.isFinite(listing[field]) || listing[field]<0)) throw new Error('Invalid '+field);
    for(const field of ['size_m2','size_min_m2','size_max_m2','capacity','total_monthly_cost'])if(listing[field]!=null&&(!Number.isFinite(listing[field])||listing[field]<0))throw new Error('Invalid '+field);
    for(const field of ['furnished','private_bathroom','private_kitchen'])if(listing[field]!=null&&typeof listing[field]!=='boolean')throw new Error('Invalid '+field);
    for(const [field,limit] of [['latitude',90],['longitude',180]]) if(listing[field]!==null && (!Number.isFinite(listing[field]) || Math.abs(listing[field])>limit)) throw new Error('Invalid '+field);
    if((listing.latitude===null)!==(listing.longitude===null)) throw new Error('Coordinates require a pair');
    if(listing.available_date!==null && (!/^\d{4}-\d{2}-\d{2}$/.test(listing.available_date) || new Date(listing.available_date+'T00:00:00Z').toISOString().slice(0,10)!==listing.available_date)) throw new Error('Invalid available date');
    if(!Number.isFinite(Date.parse(listing.observed_at))) throw new Error('Invalid observation timestamp');
    if(new URL(listing.original_listing_url).protocol!=='https:') throw new Error('Invalid listing URL');
    return listing;
  }
  function fromFloorplan(adapter, plan, at) {
    if(!plan || typeof plan.name!=='string' || !plan.name.trim() || plan.name.length>250) throw new Error('Invalid floorplan name');
    const name=plan.name.replace(/\s+/g,' ').trim();
    const native=typeof plan.sourceId==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(plan.sourceId) ? plan.sourceId : null;
    const identity=native ? 'id:'+native : 'name:'+encodeURIComponent(name.toLowerCase());
    return validate({schema_version:1, provider:adapter.id,
      listing_id:plan.entityType==='unit'?adapter.id+':unit:'+plan.providerListingId:adapter.id+':floorplan:'+identity, unit_id:plan.entityType==='unit'?plan.providerListingId:null, source_id:native,
      identity_basis:native ? 'provider_floorplan_id' : 'normalized_floorplan_name', entity_type:plan.entityType || 'floorplan',monitoring_level:plan.monitoringLevel || plan.entityType || 'room-type',
      monitor_id:adapter.id, building_id:adapter.building_id || null,
      building_name:adapter.building, room_type_id:plan.roomTypeId || native,room_type_name:plan.roomTypeName || name,provider_listing_id:plan.providerListingId || null,room_number:plan.roomNumber || null,
      total_monthly_cost:plan.totalMonthlyCost ?? null,size_m2:plan.size ?? null,size_min_m2:plan.sizeMin ?? null,size_max_m2:plan.sizeMax ?? null,capacity:plan.capacity ?? null,furnished:plan.furnished ?? null,private_bathroom:plan.privateBathroom ?? null,private_kitchen:plan.privateKitchen ?? null,deposit_raw:plan.depositRaw || null,contract_duration:plan.contractDuration || null,detail_url:plan.detailUrl || plan.bookingUrl || adapter.url,
      available_from:plan.availableDate || null,contract_start:null,booking_url:plan.bookingUrl || adapter.url,
      allocation_mode:adapter.allocation_mode || null,speed_sensitive:adapter.speed_sensitive ?? null,
      first_seen_at:null,last_seen_at:null,last_changed_at:null,source_url:adapter.url,checked_at:new Date(at).toISOString(),
      building:adapter.building, city:adapter.city, address:null, latitude:null, longitude:null,
      ...price(plan.rent,plan.priceLocale), rent_raw:String(plan.rent || '').slice(0,160), currency:'EUR',
      field_status:{rent:price(plan.rent,plan.priceLocale).rent!==null&&!plan.fromPrice?'VERIFIED':'UNKNOWN'},rent_source_url:adapter.url,
      rent_basis:'advertised_floorplan', service_cost:plan.serviceCost ?? null, room_type:plan.roomTypeName || name, surface_area:plan.size ?? null,
      available_date:plan.availableDate || null, first_seen:null, last_seen:null,
      availability_status:plan.status, observed_at:new Date(at).toISOString(),
      original_listing_url:adapter.url, evidence:String(plan.evidence || '').slice(0,350)});
  }
  root.HousingListing={fromFloorplan,validate,price};
})(globalThis);
