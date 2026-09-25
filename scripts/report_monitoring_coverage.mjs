import fs from 'node:fs';
const buildings=JSON.parse(fs.readFileSync('data/processed/student_housing_buildings.json')).buildings;
const evidence=JSON.parse(fs.readFileSync('data/raw/live-audit-2026-09-24/coverage-evidence.json'));
const fields=['address','postcode','city','latitude','longitude','housing_type','student_only','allocation_mode','release_pattern','room_types','rent_min','rent_max','furnished_options','private_bathroom','private_kitchen','official_url','application_url'];
const present=v=>v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0);
let out='# Five-property monitoring evidence — 2026-09-24 captures\n\nThis is a captured-source audit, not proof that the extension is running continuously. Browser DOM capture times are UTC; HTTP status is unknown where the browser did not expose it. No vacancy is guaranteed to remain available.\n\nCompleteness = populated evidence-backed static fields / 17: '+fields.join(', ')+'. This measures field coverage, not confidence or room metadata completeness. Unknown upper rent bounds count as missing, intentionally.\n\n| Building | Provider | GIS coverage | Verified types | Live extraction | Deepest observed level | Successful live capture UTC |\n|---|---|---|---|---|---|---|\n';
const reports=evidence.map(e=>{const b=buildings.find(b=>b.id===e.building_id),missing=fields.filter(f=>!present(b[f]));return {b,e,missing,percent:Math.round(100*(fields.length-missing.length)/fields.length)};});
for(const {b,e,percent} of reports)out+=`| ${b.name} | ${b.provider} | ${percent}% | YES — ${b.room_types.length} | ${b.id==='domain-diemen'||b.id==='se-minervahaven'?'VERIFIED capture':'PARTIALLY VERIFIED'} | ${b.id==='domain-diemen'?'unit':b.id==='se-minervahaven'?'advertisement':'room-type; positive unit state UNVERIFIED'} | ${e.captured_at} |\n`;
for(const {b,e,missing} of reports){out+=`\n## ${b.name}\n\nOfficial live source: ${e.source_url}\n\nStatic profile source: ${b.housing_source_url}\n\nEligibility source: ${b.eligibility_source}\n\nMissing static fields: ${missing.join(', ') || 'none'}.\n\n| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |\n|---|---|---|---|---|---|---|\n`;
for(const r of b.room_types)out+=`| ${r.name.replaceAll('|','/')} | ${r.provider_room_type_id ?? 'unknown'} | ${r.size_m2 ?? (r.size_min_m2!=null?r.size_min_m2+'–'+r.size_max_m2:'unknown')} | ${r.capacity ?? 'unknown'} | ${r.furnished ?? 'unknown'} | ${r.rent_min ?? 'unknown'}${r.rent_max!=null?'–'+r.rent_max:' starting price; upper unknown'} | ${r.missing_fields.join(', ')} |\n`;
if(b.service_cost_note)out+='\n'+b.service_cost_note+'\n';
}
out+=`\n## Exact flow boundaries and remaining blockers\n
- ODSE: the floorplans.aspx source above currently has ten Get Notified types. No positive unit page was exposed during this capture; shared unit parsing is therefore not live-verified for this building.
- Diemen: observed Executive Studio 1106316, unit 211038, apartment #6802, 33.78 m², EUR 1399 and deposit EUR 2798. Unit endpoint: https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/availableunits.aspx?myOlePropertyId=184283&floorPlans=1106316 . The public page says Available without an exact move-in date. Book now was not clicked. Native application submission is outside scope.
- Minervahaven: public detail https://studentexperience.com/studio-types/10?los=shortstay&academicTermId=1665 . Essential advertisement/type 10 + term 1665 is detected; no individual unit ID is exposed. Static catalogue contains six categories, but the availability selector currently exposes only this one advertisement. Other categories remain unknown, not unavailable. Term start is stored separately from available-from. Five native category IDs remain unverified.
- Both Xior pages use POST https://www.xiorstudenthousing.eu/wp-admin/admin-ajax.php with action=yardi_room_availability, property_page_id, room_type_id, semester_id and a site-issued verification token. The official page performs this request; the monitor does not bypass verification or replay tokens. Current official post-query empty DOM and inline response-rendering code are retained. Raw successful XHR JSON/HTTP status were not captured. Positive unit parsing matches the current generated DOM contract in a labelled synthetic test, but remains UNVERIFIED on live inventory. The provider code exposes apartmentId, apartmentName, minimumRent/maximumRent, sqM/sqm, availableDate and applyOnlineURL.
- Exact unit-level service cost, total monthly cost, move-in dates, deposits and contract durations remain null unless published. Most capacity values remain unknown. ODSE sizes and most furniture attributes remain unverified. Student eligibility restrictions at each Xior building remain unverified.
- Karspeldreef official monthly advance total EUR 310–330 disagrees with listed components EUR 210–230. No computed total monthly rent is supplied.
- Monitoring remains periodic browser sampling, not a provider push feed; captcha, rate limits, sleep, tab availability and source changes may delay it. Extension reload and a continuous live run are still required before claiming end-to-end production readiness.

## Changes and canonical ownership

Static buildings and nested room_types: data/processed/student_housing_buildings.json. Reproduce captured-source extraction with node scripts/build_housing_profiles.mjs, then python3 scripts/export_student_housing.py. This does not fetch new live data: replace reviewed official captures to refresh the dataset. Existing PDOK/BAG coordinates are retained.

Dynamic adapters normalize separate room-type/advertisement/unit records. History stays in the existing versioned extension storage. complete_unit_types authorizes missing-unit removal only after a successful complete response; failures and partial pages do not imply disappearance. Booking URL changes have their own event. The GIS read model joins observed types by building and native room type ID, excludes units from room-type counts, and never copies dynamic history into static GeoJSON.

Diagnostics expose sample time separately from actual request time, HTTP status when an explicit fetch provides it, errors, parsed type/unit counts and last meaningful change. Missing network evidence is null, never fabricated HTTP 200. Unknown unit counts remain null. GIS inspector system details exposes this data when connected.

Changed runtime modules: providers/{rentcafe,our-domain,our-domain-diemen,student-experience,xior}.js; model/listing.js; content.js; background.js; history/{events,reducer,service}.js; monitoring/{diagnostics,status}.js; gis/{registry,data,facts,views}.js. Existing central translations supply the three added data labels only; no new language, channel or provider.

## Validation and local GIS steps

Regression verification: parser fixtures, background/profile legacy checks, Node integration/history/monitor/Atlas tests and 10 Python export tests. Added current official captures, Diemen native-unit parsing, Xior current DOM contract, error-vs-empty diagnostics, stable deduplication, complete-response removals, price/date/booking-link changes. Live-positive Xior is explicitly not a passing production claim.

1. Start node scripts/serve-gis.mjs and open http://127.0.0.1:8765/gis.html . The local preview must say static/disconnected, not RUNNING.
2. Click each of the five existing building rows. Verify 10 / 6 / 6 / 3 / 4 room types respectively, real source links, and Unknown availability without extension observations.
3. For Diemen verify the legacy waiting-list warning remains visible. For Xior compare furnished/unfurnished categories and the service-charge caveat.
4. Reload the existing unpacked extension in Chrome, open its own dashboard and start the existing monitor. Inspect the per-building system details; solve official verification manually if required. Do not use localhost as evidence of live extension monitoring.
5. In QGIS drag gis/exports/student_housing.geojson into the canvas. Layer properties should show WGS84 (EPSG:4326); GeoJSON order is longitude, latitude. Open attributes to inspect static room_types JSON, prices and official sources. There are 18 preserved features, 15 located points and three null geometries. No fabricated coordinates or live inventory are exported.
`;
fs.writeFileSync('docs/live-monitoring-coverage.md',out);
console.log(reports.map(({b,percent,missing})=>({building:b.id,percent,missing})));
