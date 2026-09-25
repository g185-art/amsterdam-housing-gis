# Five-property monitoring evidence — 2026-09-24 captures

This is a captured-source audit, not proof that the extension is running continuously. Browser DOM capture times are UTC; HTTP status is unknown where the browser did not expose it. No vacancy is guaranteed to remain available.

Completeness = populated evidence-backed static fields / 17: address, postcode, city, latitude, longitude, housing_type, student_only, allocation_mode, release_pattern, room_types, rent_min, rent_max, furnished_options, private_bathroom, private_kitchen, official_url, application_url. This measures field coverage, not confidence or room metadata completeness. Unknown upper rent bounds count as missing, intentionally.

| Building | Provider | GIS coverage | Verified types | Live extraction | Deepest observed level | Successful live capture UTC |
|---|---|---|---|---|---|---|
| OurDomain Amsterdam South East | domain | 88% | YES — 10 | PARTIALLY VERIFIED | room-type; positive unit state UNVERIFIED | 2026-09-24T15:07:30.800Z |
| OurDomain Amsterdam Diemen | domain | 88% | YES — 6 | VERIFIED capture | unit | 2026-09-24T15:07:17.435Z |
| Student Experience Amsterdam Minervahaven | student-experience | 88% | YES — 6 | VERIFIED capture | advertisement | 2026-09-24T15:08:26.469Z |
| Xior Karspeldreef | xior | 82% | YES — 3 | PARTIALLY VERIFIED | room-type; positive unit state UNVERIFIED | 2026-09-24T15:05:39.522Z |
| Xior Naritaweg | xior | 82% | YES — 4 | PARTIALLY VERIFIED | room-type; positive unit state UNVERIFIED | 2026-09-24T15:06:46.897Z |

## OurDomain Amsterdam South East

Official live source: https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx

Static profile source: https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx

Eligibility source: https://www.thisisourdomain.nl/amsterdam-south-east/home

Missing static fields: private_bathroom, private_kitchen.

| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |
|---|---|---|---|---|---|---|
| 2 Bedroom Superior (monthly income required) | 1101760 | unknown | unknown | unknown | 2182–2443 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| 2 Bedroom (monthly income required) | 1101758 | unknown | unknown | unknown | 1957–1957 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| 1 Bedroom Superior (monthly income required) | 1101757 | unknown | unknown | unknown | 2114–2114 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| 1 Bedroom (monthly income required) | 1101756 | unknown | unknown | unknown | 1090–1767 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Studio Suite (monthly income required) | 1101762 | unknown | unknown | unknown | 1104–2049 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Executive Plus Studio (monthly income required) | 1101761 | unknown | unknown | unknown | 1489–1568 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Standard Studio | 1101569 | unknown | unknown | unknown | 498–498 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Superior Studio (monthly income required) | 1101571 | unknown | unknown | unknown | 932–1228 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Executive Studio (monthly income required) | 1101572 | unknown | unknown | unknown | 1042–1451 | capacity, size_min_m2, size_max_m2, furnished, private_bathroom, private_kitchen |
| Executive Plus Studio - Furnished (monthly income required) | 1101573 | unknown | unknown | true | 1159–1464 | capacity, size_min_m2, size_max_m2, private_bathroom, private_kitchen |

## OurDomain Amsterdam Diemen

Official live source: https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/floorplans.aspx

Static profile source: https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/floorplans.aspx

Eligibility source: https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/floorplans.aspx

Missing static fields: private_bathroom, private_kitchen.

| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |
|---|---|---|---|---|---|---|
| Superior Studio 1-person max. / Furnished | 1113962 | 22–30 | 1 | true | 1125–1399 | private_bathroom, private_kitchen |
| Executive Studio / Furnished | 1106316 | 33–39 | unknown | true | 1029–1499 | capacity, private_bathroom, private_kitchen |
| Superior Plus Studio / Furnished | 1106317 | 32–49 | unknown | true | 1090–1499 | capacity, private_bathroom, private_kitchen |
| 1-Bedroom Apartment / Unfurnished | 1106315 | 39–50 | unknown | false | 1090–1399 | capacity, private_bathroom, private_kitchen |
| 1-Bedroom Apartment / Furnished | 1106319 | 46–49 | unknown | true | 1125–1152 | capacity, private_bathroom, private_kitchen |
| 1-Bedroom Loft / Unfurnished | 1106318 | 44–48 | unknown | false | 1111–1152 | capacity, private_bathroom, private_kitchen |

## Student Experience Amsterdam Minervahaven

Official live source: https://studentexperience.com/studios?locationId=2&los=shortstay

Static profile source: https://studentexperience.com/student-housing/amsterdam/minervahaven/

Eligibility source: https://studentexperience.com/faq/amsterdam-minervahaven

Missing static fields: release_pattern, rent_max.

| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |
|---|---|---|---|---|---|---|
| Prestige | unknown | 21–30 | unknown | true | 1849 starting price; upper unknown | provider_room_type_id, capacity, rent_max |
| Essential | 10 | 20–22 | unknown | true | 1750 starting price; upper unknown | capacity, rent_max |
| Core Flex | unknown | 20–22 | unknown | true | 1849 starting price; upper unknown | provider_room_type_id, capacity, rent_max |
| Core | unknown | 20–22 | unknown | true | 1550 starting price; upper unknown | provider_room_type_id, capacity, rent_max |
| Signature | unknown | 20.5–26 | unknown | true | 1799 starting price; upper unknown | provider_room_type_id, capacity, rent_max |
| Prestige Plus | unknown | 43.2–45 | unknown | true | 2099 starting price; upper unknown | provider_room_type_id, capacity, rent_max |

## Xior Karspeldreef

Official live source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/

Static profile source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/

Eligibility source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/

Missing static fields: postcode, student_only, rent_max.

| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |
|---|---|---|---|---|---|---|
| Comfy | 32249 | 21 | unknown | true | 932 starting price; upper unknown | capacity, rent_max |
| Comfy (2 pers) | 33960 | 30 | 2 | true | 932 starting price; upper unknown | rent_max |
| Deluxe (2 pers) | 32251 | 54 | 2 | true | 1035 starting price; upper unknown | rent_max |

Official monthly advance total EUR 310–330 conflicts with the listed components (EUR 210–230). Do not sum into total rent until clarified.

## Xior Naritaweg

Official live source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/

Static profile source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/

Eligibility source: https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/

Missing static fields: postcode, student_only, rent_max.

| Published room type | Native type ID | Size m² | Capacity | Furnished | EUR/month reference | Missing room metadata |
|---|---|---|---|---|---|---|
| Comfy / Furnished | 29892 | 26 | unknown | true | 1344 starting price; upper unknown | capacity, rent_max |
| Comfy / Unfurnished | 29893 | 26 | unknown | false | 1344 starting price; upper unknown | capacity, rent_max |
| Deluxe / Furnished | 33947 | 29 | unknown | true | 1343 starting price; upper unknown | capacity, rent_max |
| Deluxe / Unfurnished | 29891 | 27 | unknown | false | 1337 starting price; upper unknown | capacity, rent_max |

Official monthly advance charges EUR 235.50–257; furniture amount varies. Exact unit total unverified.

## Exact flow boundaries and remaining blockers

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
