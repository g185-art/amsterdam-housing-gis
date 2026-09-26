# Housing Data Contract V0

**Status: FROZEN — V0 single-stream consumer interface.** Reviewed against baseline `5614b5f6555b7aa1a1e6f0a562e38a86dd4b7fac`. This document and `model/data-contract-v0.js` define the approved consumer contract. Persisted monitor/history `schema_version: 1` remains unchanged. The new read-only bridge is implemented; existing provider, scheduler, storage and UI contracts remain unchanged.

## Scope and ownership

Exactly five core entities: **Building, RoomType, MonitorStatus, Listing, HistoryEvent**. A physical Unit is a domain concept represented by a Listing with `entity_type: unit`, not a sixth entity. A room type/floorplan groups possible inventory; it is never a physical unit. An advertisement can be specific to an academic term while referring to the same RoomType.

Machine-readable field definitions, enums, identity helper and validators live in `outputs/Amsterdam-Housing-Watch/model/data-contract-v0.js`, alongside the existing listing model. They are pure and do not import adapters, access Chrome storage, fetch, start monitoring or change persistence. `data-contract-v0.examples.json` contains **synthetic illustrative objects**, not verified real availability. Field metadata includes required/nullability, examples, meaning and existing source.

V0 projection is the public naming boundary, not a competing database or new normalization writer. `model/listing.js` and existing adapters remain the ingestion truth; `history/reducer.js` remains the history truth; `data/processed/student_housing_buildings.json` remains curated property truth; `providers/registry.js` remains target/brand truth. JSON schema/storage versions must not be conflated with the consumer `contract_version: "0"` on every entity.

## Purpose, identity and relations

| Entity | Purpose | Stable identity and relation |
|---|---|---|
| Building | Static property, geography, eligibility and documented property facts | Existing registry `id` becomes `building_id`, unchanged. No name/address-generated IDs. |
| RoomType | Parent type independent of a unit or term-specific offer | `roomTypeIdV0(building_id, raw_type_id, name)` only. Native: `<building_id>:room-type:id:<encodeURIComponent(raw_type_id)>`. Fallback: `<building_id>:room-type:name:<encodeURIComponent(normalized_name)>`. |
| MonitorStatus | Evaluated operational trust/freshness for a configured target | `monitor_id` = existing TARGETS key. One row per configured target, including failed/offline targets. |
| Listing | Latest source observation of a type advertisement or an identified unit | Preserve `listing_id` verbatim. Relates to Building, target and RoomType; parent may be null only if genuinely unresolved. |
| HistoryEvent | Persisted meaningful change detected by comparison | Preserve `<monitor_id>:<sequence>`. Unique within one retained target-history stream, **not globally across independent installations/resets**. |

Normalize names exactly as existing fallback does: collapse whitespace, trim, lowercase, then encodeURIComponent. Do not slugify, hash, number rooms or append array positions. IDs are case-sensitive opaque strings. Preserve native identifiers as strings (including leading zeros). When source ID arrives after name-only identification, or a name-only type is renamed, identity changes: do not silently merge. A separately reviewed alias/migration is required; V0 deliberately exposes them as distinct identities and does not promise continuity across that transition.

Examples of existing Listing identities that MUST remain opaque:

- OD South East: `domain:floorplan:id:1101569` (or existing `name:` fallback).
- OD Diemen: `domain:diemen:floorplan:id:1113962`.
- SE: `student-experience:floorplan:id:<type>_<term>`; RoomType uses raw `room_type_id=<type>` only, never `<type>_<term>`.
- Xior: `xior:<building-slug>:floorplan:<sourceId>` or `xior:<building-slug>:unit:<providerListingId>`.
- Archived OurCampus IDs remain readable; do not remap them to OD Diemen just because geography is related.

Units require explicit observed native unit identity. Unknown `unit_id` is `null`; a floorplan always has `unit_id: null` even if it has a provider advertisement ID. Do not derive a unit ID from a room type, count, URL guess or display position. Never use a unit number/name as a fallback RoomType identity. For an unidentified parent type use `room_type_id: null` and report the missing join.

RoomType names are display attributes, not availability. Aggregate one RoomType for each canonical ID from observed parents. If multiple terms have the same type ID, retain separate Listings. Conflicting parent descriptions need a documented deterministic selection (latest observed label with stable listing-ID tie break); never average prices into a RoomType. Static building `room_types` descriptions are not evidence that a type is monitored.

## MonitorStatus semantics and deterministic mapping

Exactly four top-level values; **these are operational trust, not availability**:

| State | Meaning |
|---|---|
| VERIFIED | Running, fresh, successful and sufficiently complete observation on a supported verified target. Does not mean rooms are available, booked or guaranteed. |
| EXPERIMENTAL | Running target whose successful/recent observation is not validated enough for trusted availability. Includes Xior's registry classification and unknown/partial availability. |
| ERROR | Running target with explicit failure, verification challenge, parse/network/history/read error, lost monitoring tab, empty/unusable sample or stale evidence. |
| OFFLINE | Engine stopped, disconnected, or data is a preview/import rather than an active local monitor. Historical observations can still exist. |

Precedence: OFFLINE first; then ERROR; then EXPERIMENTAL; otherwise VERIFIED. `EXPERIMENTAL` does not conceal an actual error. A CAPTCHA is ERROR, not empty inventory. A merely unknown availability sample without an explicit failure is EXPERIMENTAL. Missing/unrecognized diagnostic state must never become VERIFIED.

Projection uses one `evaluated_at` per snapshot. Threshold = `max(180000, interval_seconds * 2500)`, matching current code. Successful timestamp must be present and not in the future; age must be within threshold. All relevant current type samples must be nonempty and fresh, tab identity present, and no paused/failure/history/read error. Explicit non-success diagnostics override success. Missing evidence becomes ERROR with an honest reason. When healthy but registry marks target experimental, or availability is partial/unknown, return EXPERIMENTAL. `last_success` only means the existing `lastGood` accepted a parse, not that a unit was verified.

| Target label | monitor_id | building_id | provider | Registry qualification |
|---|---|---|---|---|
| OD South East | domain | domain-south-east | domain | supported; runtime checks still required |
| OD Diemen | domain-diemen | domain-diemen | domain | supported; runtime checks still required |
| SE Minervahaven | student-experience | se-minervahaven | student-experience | supported; current failures must show ERROR |
| Xior Karspeldreef | xior-karspeldreef | xior-karspeldreef | xior | experimental, never VERIFIED while this designation remains |
| Xior Naritaweg | xior-naritaweg | xior-naritaweg | xior | experimental, never VERIFIED while this designation remains |

These are IDs/qualifications, **not claims about current live status**. V0 producers derive targets from the registry, not a duplicate production list. Archived campus and unconfigured Brinktoren are not current monitor rows; their histories remain compatible. Static GIS-only buildings remain in Building without implying a MonitorStatus or available Listing.

## Availability, geography and nulls

Availability enum retains existing lowercase `available`, `unavailable`, `unknown`. The domain concept UNKNOWN means literal `unknown`; it is neither false nor an available/unavailable observation. A stale available observation stays `availability_status: available` with `observation_fresh: false` and `current_available: false`.

`current_available` requires an explicit available observation, fresh record, VERIFIED target and no observation uncertainty/read failure. Freshness of the latest record alone is insufficient. EXPERIMENTAL observations may retain their raw availability but cannot pass this trusted-current flag. This is intentionally stricter than existing GIS behavior. It applies only to V0; the existing GIS UI has not been migrated.

Coordinates use WGS84 / EPSG:4326 decimal degrees. Fields are named latitude/longitude; GeoJSON positions are **[longitude, latitude]**. Both missing = both null and null geometry, never [0,0]. V0 places building geography on Building; join by `building_id`, not by display label. Existing GIS already joins building coordinates onto listing points; those are not physical unit coordinates. Do not interpret marker presence as inventory.

Money and area remain null when unknown. A range has null exact rent/area. `rent_min` alone is not an exact rent. `available_date` and `contract_start` are distinct; an SE term start must not fill missing availability. Timestamps are normalized UTC ISO strings with milliseconds; day-only dates are YYYY-MM-DD and not localized instants. Null differs from false and zero. No real-world facts may be inferred by the validator from schema compliance.

## Building fields

All fields below are required keys. Nullable fields use JSON `null`, never omitted, empty numeric strings or zero as an unknown sentinel. Optional future extensions are allowed but not part of V0 guarantees.

| Field | Type | Nullable | Example | Meaning / source of truth |
|---|---|---|---|---|
| `contract_version` | enum `0` | no | `"0"` | Consumer contract version; independent of persisted schema_version=1. Source: `V0 projection`. |
| `building_id` | string | no | `"domain-south-east"` | Stable registry ID; never derive from displayed name. Source: `processed buildings.id`. |
| `name` | string | no | `"OurDomain Amsterdam South East"` | Official/display building name. Source: `processed buildings.name`. |
| `provider` | string | no | `"domain"` | Provider brand ID, not monitor target ID. Source: `processed buildings.provider`. |
| `city` | string | yes | `"Amsterdam"` | Recorded city; not inferred from coordinates. Source: `processed buildings.city`. |
| `address` | string | yes | `null` | Recorded address. Source: `processed buildings.address`. |
| `latitude` | number | yes | `null` | WGS84 latitude; paired with longitude. Source: `processed buildings.latitude`. |
| `longitude` | number | yes | `null` | WGS84 longitude; GeoJSON order is [longitude, latitude]. Source: `processed buildings.longitude`. |
| `location_precision` | string | yes | `null` | Recorded coordinate precision, not a unit location. Source: `processed buildings.location_precision`. |
| `coordinate_source` | string | yes | `null` | Recorded geocoding source. Source: `processed buildings.coordinate_source`. |
| `source_url` | url | yes | `null` | Recorded property source; may be general, not fact-specific proof. Source: `processed buildings.source_url`. |
| `application_url` | url | yes | `null` | Recorded official application link; null if no verified route. Source: `processed buildings.application_url`. |
| `student_only` | boolean | yes | `null` | True student-only, false explicitly mixed, null unknown. Source: `processed buildings.student_only`. |
| `eligibility` | string | yes | `null` | Recorded eligibility text, not a decision on an applicant. Source: `processed buildings.eligibility`. |
| `eligibility_source` | url | yes | `null` | Source for eligibility statement. Source: `processed buildings.eligibility_source`. |
| `rent_min` | number | yes | `null` | Static documented lower bound; not current inventory rent. Source: `processed buildings.rent_min`. |
| `rent_max` | number | yes | `null` | Static documented upper bound; null for starting-price-only evidence. Source: `processed buildings.rent_max`. |

## RoomType fields

All fields below are required keys. Nullable fields use JSON `null`, never omitted, empty numeric strings or zero as an unknown sentinel. Optional future extensions are allowed but not part of V0 guarantees.

| Field | Type | Nullable | Example | Meaning / source of truth |
|---|---|---|---|---|
| `contract_version` | enum `0` | no | `"0"` | Consumer contract version; independent of persisted schema_version=1. Source: `V0 projection`. |
| `room_type_id` | string | no | `"domain-south-east:room-type:id:1101569"` | Globally scoped V0 identity, generated only by roomTypeIdV0. Source: `derived from building + raw type ID or normalized name`. |
| `building_id` | string | no | `"domain-south-east"` | Owning Building; required to disambiguate raw type IDs. Source: `normalized listing building_id / reviewed legacy mapping`. |
| `provider` | string | no | `"domain"` | Provider brand ID. Source: `TARGETS[target].provider`. |
| `source_id` | string | yes | `"1101569"` | Raw provider room-type ID; not SE type-plus-term source_id. Source: `normalized listing.room_type_id`. |
| `identity_basis` | enum `provider_room_type_id`, `normalized_room_type_name` | no | `"provider_room_type_id"` | Whether identity depends on native ID or unstable name fallback. Source: `derived`. |
| `name` | string | no | `"Standard Studio"` | Observed type label; display name can change with same native ID. Source: `normalized listing.room_type_name or room_type`. |

## MonitorStatus fields

All fields below are required keys. Nullable fields use JSON `null`, never omitted, empty numeric strings or zero as an unknown sentinel. Optional future extensions are allowed but not part of V0 guarantees.

| Field | Type | Nullable | Example | Meaning / source of truth |
|---|---|---|---|---|
| `contract_version` | enum `0` | no | `"0"` | Consumer contract version; independent of persisted schema_version=1. Source: `V0 projection`. |
| `monitor_id` | string | no | `"domain"` | Stable target ID, one status per target. Source: `TARGETS key`. |
| `building_id` | string | no | `"domain-south-east"` | Building monitored by this target. Source: `TARGETS.building_id`. |
| `provider` | string | no | `"domain"` | Provider brand ID. Source: `TARGETS.provider`. |
| `status` | enum `VERIFIED`, `EXPERIMENTAL`, `ERROR`, `OFFLINE` | no | `"OFFLINE"` | Operational trust state, never housing availability. Source: `conservative projection of live monitor state`. |
| `last_checked` | timestamp | yes | `null` | Last attempted observation, converted from lastChecked milliseconds. Source: `state.sites[target].lastChecked`. |
| `last_success` | timestamp | yes | `null` | Last successfully parsed observation, not necessarily verified availability. Source: `state.sites[target].lastGood`. |
| `evaluated_at` | timestamp | no | `"2026-09-26T00:00:00.000Z"` | Clock at which freshness and trust were evaluated. Source: `projection clock`. |
| `freshness_threshold_ms` | integer | no | `180000` | Maximum sample age; max(180000, configured interval seconds * 2500). Source: `existing monitor/GIS freshness rule`. |
| `reason` | string | yes | `"Monitoring stopped"` | Human-readable failure/offline/unverified explanation; not a new enum. Source: `diagnostics/status/historyError or projection explanation`. |
| `source_url` | url | no | `"https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx"` | Official observation target page. Source: `TARGETS.applicationUrl`. |

## Listing fields

All fields below are required keys. Nullable fields use JSON `null`, never omitted, empty numeric strings or zero as an unknown sentinel. Optional future extensions are allowed but not part of V0 guarantees.

| Field | Type | Nullable | Example | Meaning / source of truth |
|---|---|---|---|---|
| `contract_version` | enum `0` | no | `"0"` | Consumer contract version; independent of persisted schema_version=1. Source: `V0 projection`. |
| `listing_id` | string | no | `"domain:floorplan:id:1101569"` | Existing stored opaque ID; preserved verbatim, never reconstructed by consumers. Source: `normalized listing.listing_id`. |
| `monitor_id` | string | no | `"domain"` | Storage/observation target owning this listing. Source: `listing.monitor_id or validated legacy partition`. |
| `building_id` | string | no | `"domain-south-east"` | Owning Building; unresolved legacy records must be reported, not guessed. Source: `listing.building_id or reviewed mapping`. |
| `provider` | string | no | `"domain"` | Provider brand ID. Source: `TARGETS[monitor_id].provider`. |
| `room_type_id` | string | yes | `"domain-south-east:room-type:id:1101569"` | V0 RoomType reference; null if unit parent cannot be established. Source: `roomTypeIdV0 using parent room-type identity`. |
| `entity_type` | enum `floorplan`, `unit` | no | `"floorplan"` | floorplan is aggregate or advertisement; unit requires observed native identity. Source: `listing.entity_type`. |
| `unit_id` | string | yes | `null` | Observed provider unit identifier only; always null for floorplans. Source: `listing.unit_id`. |
| `source_id` | string | yes | `"1101569"` | Preserved raw observed entity ID, including SE type_term where supplied. Source: `listing.source_id`. |
| `provider_listing_id` | string | yes | `null` | Raw provider advertisement/unit ID, not proof of a physical room number. Source: `listing.provider_listing_id`. |
| `academic_term_id` | string | yes | `null` | SE academic term; never folded into RoomType identity. Source: `listing.academic_term_id`. |
| `availability_status` | enum `available`, `unavailable`, `unknown` | no | `"unknown"` | Last observed state; not a promise of current bookability. Source: `listing.availability_status`. |
| `observation_fresh` | boolean | no | `false` | Recent, healthy observation with no history/read uncertainty. Source: `consumer projection`. |
| `current_available` | boolean | no | `false` | True only when fresh, explicit available AND monitor trust VERIFIED. Source: `consumer projection`. |
| `rent` | number | yes | `null` | Exact observed monthly EUR price only; no range midpoint or starting price. Source: `listing.rent`. |
| `rent_min` | number | yes | `null` | Observed lower bound; can be a starting price. Source: `listing.rent_min`. |
| `rent_max` | number | yes | `null` | Observed upper bound; null when only a starting price exists. Source: `listing.rent_max`. |
| `rent_raw` | string | no | `""` | Original price text; empty string means no label observed. Source: `listing.rent_raw`. |
| `currency` | enum `EUR` | no | `"EUR"` | Only EUR supported by current parser. Source: `listing.currency`. |
| `rent_basis` | enum `advertised_floorplan`, `advertised_starting_price`, `observed_unit` | no | `"advertised_floorplan"` | Preserved price provenance label; see documented current misclassification. Source: `listing.rent_basis`. |
| `service_cost` | number | yes | `null` | Explicit separate cost, never assumed included or zero. Source: `listing.service_cost`. |
| `surface_area` | number | yes | `null` | Exact m² only; ranges retain unknown exact area. Source: `listing.surface_area`. |
| `size_min_m2` | number | yes | `null` | Observed lower area bound. Source: `listing.size_min_m2`. |
| `size_max_m2` | number | yes | `null` | Observed upper area bound. Source: `listing.size_max_m2`. |
| `available_date` | date | yes | `null` | Explicit availability date, never inferred from SE contract start. Source: `listing.available_date`. |
| `contract_start` | date | yes | `null` | Explicit contract start, distinct from availability. Source: `listing.contract_start`. |
| `observed_at` | timestamp | no | `"2026-09-26T00:00:00.000Z"` | Time this source observation was collected. Source: `listing.observed_at`. |
| `first_seen` | timestamp | yes | `null` | First observed locally; null before history reducer, not publication date. Source: `history record listing.first_seen`. |
| `last_seen` | timestamp | yes | `null` | Most recent observation of this record; not last successful target check. Source: `history record listing.last_seen`. |
| `original_listing_url` | url | no | `"https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx"` | Recorded source URL, possibly a floorplan page rather than a unit page. Source: `listing.original_listing_url`. |
| `booking_url` | url | yes | `null` | Observed official application/navigation URL; does not submit anything. Source: `listing.booking_url`. |

## HistoryEvent fields

All fields below are required keys. Nullable fields use JSON `null`, never omitted, empty numeric strings or zero as an unknown sentinel. Optional future extensions are allowed but not part of V0 guarantees.

| Field | Type | Nullable | Example | Meaning / source of truth |
|---|---|---|---|---|
| `contract_version` | enum `0` | no | `"0"` | Consumer contract version; independent of persisted schema_version=1. Source: `V0 projection`. |
| `event_id` | string | no | `"domain:1"` | Existing target:sequence ID; unique only within a retained target history stream. Source: `history event.event_id`. |
| `sequence` | integer | no | `1` | Positive monotonically allocated target-history sequence. Source: `history event.sequence`. |
| `type` | enum `BOOKING_URL_CHANGED`, `ROOM_TYPE_DISCOVERED`, `SOURCE_ENTRY_MISSING`, `NEW_LISTING`, `LISTING_REMOVED`, `PRICE_CHANGED`, `AVAILABILITY_DATE_CHANGED`, `LISTING_RETURNED` | no | `"NEW_LISTING"` | Meaningful observed change type. Source: `history event.type`. |
| `monitor_id` | string | no | `"domain"` | Target/storage partition; required for brand disambiguation. Source: `history partition key`. |
| `provider` | string | no | `"domain"` | Provider brand ID. Source: `TARGETS[monitor_id].provider`. |
| `building_id` | string | yes | `null` | Related building from retained listing; null when no reliable join exists. Source: `history listing join`. |
| `room_type_id` | string | yes | `null` | V0 RoomType reference, not a raw provider type ID. Source: `history listing join`. |
| `listing_id` | string | no | `"domain:floorplan:id:1101569"` | Existing related Listing ID even if no current row remains. Source: `history event.listing_id`. |
| `entity_type` | enum `floorplan`, `unit` | no | `"floorplan"` | Observed granularity, not an assertion that a type is a unit. Source: `history event.entity_type`. |
| `observed_at` | timestamp | no | `"2026-09-26T00:00:00.000Z"` | Observation that detected the change, not the real-world release time. Source: `history event.observed_at`. |
| `before` | json | yes | `null` | Type-dependent previous value, not a full Listing snapshot. Source: `history event.before`. |
| `after` | json | yes | `"available"` | Type-dependent new value, not a full Listing snapshot. Source: `history event.after`. |
| `source_url` | url | yes | `null` | Source captured with event only; old events did not persist it, so null. Source: `event-time source if present; otherwise null`. |

## History pipeline and payloads

Existing pipeline: `recordReport` → adapter normalized Listing → `HistoryRepository.record` → `reduceObservation(previous, batch)` → event allocation/persistence. The V0 service projects stored events; it must not re-run comparisons, replay initial availability, or generate its own synthetic history.

| type | before | after | Trigger |
|---|---|---|---|
| NEW_LISTING | null or `unavailable` | `available` | First confirmed observed availability, not necessarily first publication |
| NEW_LISTING (existing second form) | `{provider_listing_id: string or null}` | `{provider_listing_id: string}` | New unseen provider listing identity while aggregate stays available |
| LISTING_RETURNED | `unavailable` | `available` | Previously available, then explicitly unavailable, now available again |
| LISTING_REMOVED | `available` | `unavailable` | Explicit unavailability after confirmed availability; not proof of rental/booking |
| PRICE_CHANGED | price object | price object | At least one comparable non-null rent/rent_min/rent_max/service_cost changed |
| AVAILABILITY_DATE_CHANGED | YYYY-MM-DD | YYYY-MM-DD | Both known and different |
| BOOKING_URL_CHANGED | URL string | URL string | Both known and different |
| ROOM_TYPE_DISCOVERED | null | display label string | Reducer's current catalog-discovery logic, not necessarily globally distinct RoomType |
| SOURCE_ENTRY_MISSING | `observed` | `not_in_current_response` | Previously seen entry absent in successful catalog response; not removal |

Price objects have `rent`, `rent_min`, `rent_max`, `service_cost`, each number|null. `before`/`after` are this tagged union, not whole Listing objects. The validator checks these event-specific payload shapes and comparable changes; the reducer remains responsible for deciding whether the observed transition actually occurred.

Repeated identical observations update `last_seen`, sample counts and compressed versions/coverage, not duplicate market events. Replayed or older batch timestamps (`<= last_observed_at` for the partition) are ignored. Comparison uses last confirmed availability, so available → unknown → available is not a return event. Errors, gaps and missing entries mark uncertainty and observation gaps. Source-missing emits once until the entry reappears. Known→unknown price/date is not a fabricated price/date change. Consumers deduplicate delivered events by event_id within a single history stream; never by timestamp alone, since different events can share a timestamp.

**Qualified absence exception:** reducer synthesizes unit-unavailable ONLY when the source explicitly supplied a successfully collected `complete_unit_types` response for that unit's parent and the known unit is absent. A missing DOM row, CAPTCHA, partial result or failed request does not qualify. Floorplan disappearance only marks missing/uncertain. Coverage and episodes retain gaps and censoring; elapsed time is observed bounds, not exact market duration. Never backdate an event to a guessed release or disappearance time.

Existing event IDs can collide after storage reset, reinstallation or combining independent machines. V0 is scoped to one retained local history stream. Cross-stream merge is unsupported until stream identity is designed; no invented global UUID is attached to old records. Sources were not snapshotted in old events: `source_url` must be null unless captured at event time. Current listing source may be shown separately as current context, not claimed as historical provenance.

## Current inconsistencies and migration register

| Existing inconsistency | Canonical V0 decision | V0 mapping / retained limitation |
|---|---|---|
| `provider` means adapter/target in history partitions; brand in some normalized records | provider always brand, monitor_id always target | Derive through registry in one service; retain original storage keys and listing IDs. No bulk rewrite. |
| raw `room_type_id` is native, sometimes null; source_id for SE includes term | RoomType room_type_id globally scoped by building; Listing reference uses that same ID | Preserve raw type in RoomType.source_id and entity source in Listing.source_id; consumer projection only. Never overwrite stored raw room_type_id, used by complete_unit_types. |
| building `id`/`building_id`, GIS `property_id`, listing building-name fallback | building_id is the reference | Use registry ID; explicit reviewed mapping for legacy records, notably campus. Report unresolved records, do not discard silently. |
| `first_seen` and `first_seen_at`, `last_seen` and `last_seen_at`, `checked_at` and `observed_at` | first_seen, last_seen, observed_at | Prefer reducer-maintained fields. Conflict must be reported, not arbitrary last-write wins; null before history. |
| `size_m2`/`surface_area`, `available_from`/`available_date`, `building`/`building_name` | surface_area, available_date, Building.name | Prefer existing normalized canonical fields; explicit null retained. Report differing non-null aliases. |
| `healthy/degraded/stopped/disconnected` vs GIS `healthy/partial/stale/attention/stopped` vs diagnostics | four V0 trust states | Implemented once in v0-projection.js. Existing UI states are NOT already V0. |
| GIS providerHealth can call empty plans healthy; dashboard requires nonempty and tab | conservative evidence requirement above | New projection must reject empty/missing sample without changing scheduler. |
| GIS can count available plans on an experimental provider as current | current_available requires VERIFIED | V0 recomputes this flag and never reuses legacy GIS current_available. Do not silently change current UI during contract work. |
| `NEW_LISTING` has two payload forms; events omit target/building/type-source references | preserve union and IDs; join related identity where known | Event validator/projection must support both. Do not invent historical source. |
| ROOM_TYPE_DISCOVERED compares raw IDs (including null) and only previous batch catalog | retain stored event as emitted; not authoritative unique type creation | Null IDs may suppress discovery, term variants may duplicate it in a batch. Fixing reducer behavior requires separately reviewed tests/migration. |
| shared factory labels even unit records advertised_floorplan; Xior can label type records observed_unit | normalize non-starting-price basis to entity_type; preserve original in source_values.rent_basis | Projection labels granularity only, never verified price. Provider data/storage remains unchanged. |
| Xior/SE adjust rent after field_status.rent was computed | V0 omits unreliable legacy field_status | Do not derive verified price from that flag; a correction needs separate producer tests. |
| speed_sensitive is boolean in some providers, `conditional` string in Diemen | omitted from V0 core | Retain internally; future optional field must define a single type. |
| events sequence reset with local history | IDs stream-scoped | Do not merge installations as a global event ledger. |

Unresolved legacy data should produce diagnostics in the service envelope, not fabricated IDs or loss of stored records. Schema validation alone cannot establish official ownership of a URL: producer must use the existing verified source/officialLink rules. Generic provider URLs remain honestly generic.

## Wang's implemented consumer interface

Import `readV0` from `outputs/Amsterdam-Housing-Watch/model/v0-client.js`.
It returns exactly `{contractVersion, buildings, monitorStatus, roomTypes, listings, history}`.
`contractVersion` is the string `"0"`. Collections contain the five entity types;
roomTypes/listings jointly form the inventory dataset. Every entity also carries
`contract_version: "0"` for portable export. No source adapter import is needed.

```js
import {readV0} from './model/v0-client.js';
try {
  const {contractVersion, buildings, monitorStatus, roomTypes, listings, history} = await readV0();
  const current = listings.filter(l => l.current_available);
  // Render using buildings and monitorStatus; never derive trust from raw status.
} catch (error) {
  // Display unavailable/retry. Do not interpret a failed read as empty inventory.
}
```

Supported contexts: installed extension `gis.html`, `dashboard.html`, `history.html`;
or the existing top-level localhost bridge on `http://127.0.0.1:8765/`,
`/gis.html`, `/dashboard.html`. Reload the installed extension once after updating
its code. Other origins/frames are denied. Chrome must be running for live data.
No extension connection means the Promise rejects; it does not return fictitious
OFFLINE rows or fake empty history. A connected but stopped monitor yields OFFLINE.

The client sends `housing-data-v0` in extension pages, or `local-monitor/read-v0`
on the trusted local bridge. Neither path calls start/connectLocalMonitor.
Background serializes the read against its existing write queue; `v0-service.js`
reads the selected runtime/history keys together and loads curated property data.
`v0-projection.js` performs the sole canonical mapping and validation. No storage
mutation, alert, provider fetch, geocoding, unit discovery or history recomputation
occurs. Do not request arbitrary runtime commands from Wang's code.

History includes **all retained events**, not the five-event GIS slice or the
100-event history UI slice. No merge across independent installations is supported.
A malformed partition, duplicate event ID, unresolved building or invalid required
field rejects the snapshot rather than silently losing records. Missing references
on a retained event remain nullable when the listing is no longer retained.
Responses over 64 MiB reject explicitly; no silent truncation. Current per-target
storage already has a 2 MB guard. Bulk offline analysis is separate from this API.

### Conservative live qualification

Production service initially passes no `verifiedTargets` qualification. Thus all
five targets remain EXPERIMENTAL on otherwise good samples, ERROR on known failure
or missing/stale data, and OFFLINE while stopped. No target graduates merely from
registry `supported` or unit-test results. Projection supports a reviewed internal
qualification list for future deployment validation; the bridge does not accept
caller-supplied qualifications. Xior's experimental registry designation still
prevents VERIFIED. This is intentional conservative behavior, not a freeze blocker.

### Optional provenance additions

| Field | Entity | Required | Nullable | Type / meaning / source |
|---|---|---|---|---|
| `source_values` | Listing, HistoryEvent | no | no | JSON object of whitelisted original values; e.g. `{"rent_basis":"observed_unit"}`. Projection copies named raw fields, never arbitrary storage/profile data. |
| `projection_issues` | Listing | no | no | string[]; e.g. `["surface_area differs from size_m2; surface_area retained"]`. Derived conflict/fallback/normalization notes. |

Listing source_values retains raw provider/source/type/unit/listing IDs, price basis
and rent bounds, area aliases, availability-date aliases and timestamp aliases.
HistoryEvent source_values retains original provider and before/after payloads.
The canonical field tables specify precedence. Null remains null: an alias does
not fill an unknown canonical value. Non-starting-price rent_basis is normalized
to `observed_unit` for observed units and `advertised_floorplan` for floorplans;
this does not prove the price itself verified. `advertised_starting_price` stays
unchanged. Archived campus is joined by its reviewed registry name and provider,
never relabeled as domain-diemen. Its listings/history remain available while it
has no active MonitorStatus row.

## Versioning and freeze decision

`contract_version: "0"` / envelope `contractVersion: "0"` distinguishes the public
contract from persisted schema_version. Required names/types/nullability and ID
algorithms are frozen. No silent enum meaning changes. Enum expansion is potentially
breaking for exhaustive consumers and requires a new version. Additive optional
fields with documented semantics, absence tolerated and unchanged existing meanings
are safe; consumers ignore unknown optional fields.

Use `validateV0` for field, identity, event-payload and VERIFIED-age checks;
`validateCurrentAvailabilityV0` checks matching identities, trust and observation
age. Validation cannot establish source authenticity or real-world completeness.

The user's approved conservative rules resolve the candidate decisions:

- Scoped native RoomType identities, with lower-confidence migration-sensitive name fallback.
- No unqualified target becomes VERIFIED; active failures and inactive monitors stay distinct.
- Single retained stream; no global identity/merge promise.
- Legacy catalog events remain verbatim recorded observations, not a guarantee of distinct type discovery. No retroactive repair or fabricated historical source.
- Safe price-label normalization only in projection, with raw values preserved.
- Read-only client, full retained history, strict trusted-page boundary and explicit read failures.

**V0 can be frozen for these stated guarantees.** Unknown real-world fields are
intentional nullable values, not open schema decisions. Provider live qualification,
name-to-native alias continuity, cross-stream merging and paginated bulk history
are outside V0 and must not be inferred by consumers. Current UI still uses its
legacy service until Wang explicitly adopts readV0.

Tests: `node --test tests/data-contract-v0.test.mjs tests/v0-consumer.test.mjs`;
the main test runner includes these plus the existing regression checks.
`tests/legacy/background-tests.mjs` checks read-only bridge behavior and access
restrictions. `docs/read-v0-example.json` is a complete synthetic five-target output,
not production inventory or proof of live provider behavior.
