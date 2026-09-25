# Six-property monitor — implementation and validation report

Date: 2026-09-23. Runtime version: 1.4.0.

## Delivery status

The scheduler is configured for exactly six targets. OC is no longer scheduled;
its adapter and saved history remain readable. The same `gis.html` is the primary
extension page and localhost preview. No additional provider or application
submission was added.

**Configured does not mean running:** this work verified public pages, offline
fixtures, mocked Chrome integration and localhost UI. It did not reload the user's
installed Chrome extension or prove continuous production monitoring. Localhost
has no access to Chrome extension storage and correctly reports “Live availability
unavailable”. Do not interpret this delivery as six proven live feeds.

## 1. Scope and exact monitored pages

| Target / monitor key | Official source URL | Verified collection capability |
| --- | --- | --- |
| OD South East / `domain` | https://southeast-thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-south-east/floorplans.aspx | Public room-type cards; 10 types observed |
| OD Diemen / `domain-diemen` | https://thisisourdomain.securerc.co.uk/onlineleasing/ourdomain-amsterdam-diemen/floorplans.aspx | Public room-type table; 6 types observed |
| SE Minervahaven / `student-experience` | https://studentexperience.com/studios?locationId=2&los=shortstay | Public studio-type/academic-term cards; 2 cards observed |
| Xior Brinktoren / `xior-brinktoren` | https://www.xiorstudenthousing.eu/netherlands/amsterdam/brinktoren-student-accommodation/ | Coming soon; no published selector. Reports unavailable data, never fabricated types or zero stock |
| Xior Karspeldreef / `xior-karspeldreef` | https://www.xiorstudenthousing.eu/netherlands/amsterdam/karspeldreef-student-accommodation/ | 3 room types; official availability query returned Not available |
| Xior Naritaweg / `xior-naritaweg` | https://www.xiorstudenthousing.eu/netherlands/amsterdam/naritaweg-student-accommodation/ | 4 room types; official availability query returned Not available |

These are observations during this work, not current vacancy guarantees. No
undocumented inventory API is called. Xior runs its own public page query after
opening the selector and advancing its first, room-type step in an authorized
monitor tab. The extension never advances a room/application step.

## 2. Room types discovered from the official pages

Names are discovered by adapters; the following list is an inspection record,
not a hardcoded target-name list.

- **South East:** Standard Studio; Superior Studio; Executive Studio; Executive
  Plus Studio; Executive Plus Studio - Furnished; Studio Suite; 1 Bedroom;
  1 Bedroom Superior; 2 Bedroom; 2 Bedroom Superior. The source appends
  `(monthly income required)` to all except Standard Studio; parsing retains it.
- **Diemen:** Superior Studio 1-person max. | Furnished; Executive Studio |
  Furnished; Superior Plus Studio | Furnished; 1-Bedroom Apartment | Unfurnished;
  1-Bedroom Apartment | Furnished; 1-Bedroom Loft | Unfurnished.
- **Minervahaven selector:** Signature studio (type 11, term 1646), Essential
  studio (type 10, term 1681). The first card exposed “I want this studio”; the
  second exposed only “More info” and therefore remains **unknown**, not available.
  The FAQ advertises additional categories; those are not assumed to be live
  selector inventory. Unit selection after registration is outside this monitor.
- **Karspeldreef:** Comfy (32249), Comfy (2 pers) (33960), Deluxe (2 pers) (32251).
- **Naritaweg:** Comfy / Furnished (29892), Comfy / Unfurnished (29893),
  Deluxe / Furnished (33947), Deluxe / Unfurnished (29891).
- **Brinktoren:** none published in the inspected page. No sample room types are
  promoted to production data.

## 3. Granularity and allocation

OD is room-type level, not a count of apartments. SE is room-type + academic-term
level. Xior is room-type level, with an optional provider UnitID from a loaded
public room selection link; it is **not a complete unit inventory enumerator**.
Room numbers and exact unit rent remain null when not exposed. A starting price
is stored in `rent_min`, with `rent` and `rent_max` null. Dutch thousands/decimal
separators are parsed explicitly for these sources.

| Target | Classification | Speed-sensitive |
| --- | --- | --- |
| OD South East | first_come_first_served | true |
| OD Diemen | first_come_first_served + legacy_waitlist_exception | conditional |
| SE Minervahaven | first_come_first_served | true |
| Xior, all three | direct_reservation; rolling releases | true |

Diemen displays: “Public availability is monitored, but some inventory may still
be subject to legacy waiting-list priority.” This classification follows the
requested policy; the legacy waitlist exception was not independently revalidated
against a current complete allocation policy in this run. Public advertising is
not a guarantee of allocation. Xior is not labeled confirmed FCFS.

The current Diemen booking page explicitly allows students only for Superior
Studio 1-person max., with a guarantor, and applies income requirements. The Atlas
eligibility note was corrected to match that source. SE FCFS is stated at
https://studentexperience.com/faq/amsterdam-minervahaven .

## 4. Architecture and data

`ACTIVE_SITES` controls scheduling; `SITES` retains active and archived adapters.
`monitor_id` identifies one building's independent scheduling/history partition;
`provider` identifies the platform. Legacy `domain` and `campus` keys are retained.
Diemen and Xior history use distinct monitor partitions, avoiding shared-provider
ID collisions. New event IDs include the monitor partition.

All normalized observations retain the original schema plus building ID/name,
room-type ID/name, nullable unit reference/number, rent/service/total cost,
area/capacity/furnished, available-from/contract-start, booking/source URLs,
allocation/speed classification and checked/first/last/changed timestamps.
Unknown facts remain null. The history reducer owns first/last/changed timestamps.
SE contract start can be read from the matching published academic-term option;
“Now” in an Xior template is not invented into a calendar date.

The existing historical reducer, local repository, queue, retry/backoff, pause on
verification, sound and notification transport remain. New catalog events:
`ROOM_TYPE_DISCOVERED` and `SOURCE_ENTRY_MISSING`. Missing entries cause
uncertainty, not a claim that a tenant rented the unit. Explicit unavailable
observations still produce `LISTING_REMOVED` after observed availability.
Existing price/date/return/new-opportunity events remain supported.

GIS joins by building and platform, with health keyed by monitor target. OC
archives can still be located but cannot count as live stock. Offline count is an
em dash; building details show the requested unavailable-data text, allocation,
Diemen warning, last check, detected types and official booking link. Static
GeoJSON remains shared with QGIS; no live observations are written into it.

## 5. Notifications

Existing Chrome notification/sound layer is preserved. Initial confirmed
availability, unavailable→available, a new available type, or a newly observed
bookable UnitID can alert. Stable state ignores nonce URLs and cosmetic label
changes. Unknown→available after an already-confirmed available state does not
repeat the same alert. Payload contains building/provider, type, observed price,
known date (or unknown), official URL and detection time. Clicking opens the
saved source/booking URL. No email or Telegram messages are sent.

Xior loading templates are suppressed for the initial 20 seconds, preventing
routine loading from repeatedly generating unknown-state alerts. Persistent
unknown, verification, inaccessible selectors and storage/notification failures
remain visible. Poll intervals remain configurable at 60/120/300 seconds;
network failures back off up to 15 minutes. This is polling, not instant delivery.

## 6. Validation

Run from the repository root:

```sh
node scripts/test.mjs
```

Use `GIS_PYTHON=/path/to/python3` if required. The command runs syntax/import/
manifest checks, the original 13 parser fixtures, background/profile/login
regressions, Node test suites, Python GIS tests and generated-data parity checks.

Latest complete run: 47 Node tests and 10 Python GIS tests passed, plus the
original parser/background/profile/login checks. The final test log is `work/six-property-monitor/final-tests.log`. Tests cover the
six-target scope, independent failures, legacy storage, repeated observations,
new types, explicit removals, missing entries, price/date changes, duplicates,
malformed input, nullable prices, safe unknown states, direct links and UI joins.
Brinktoren's positive-path test is explicitly synthetic: a future selector has
not been observed. Xior's positive loaded-room path also remains fixture-tested;
only its unavailable path was verified on the live pages.

Browser QA: the six-target filter returns 6 records; offline availability shows
an em dash; Diemen details show its warning; OC remains static/archive-only.
No QGIS GUI automation, live application submission, CAPTCHA solving or security
bypass was used.

## 7. Remaining limitations and next step

1. Reload version 1.4.0 in Chrome at the same extension directory, review its new
   website permissions, open GIS → 监测 and start. Check each dedicated tab and
   use the test notification. This installed-extension run is still required.
2. Observe a genuine available Xior response before calling its positive path
   production-proven. Its initial DOM contains misleading template rows and
   even stale application URLs; unavailable badges must win over those URLs.
3. Brinktoren has no public room selector today. It can be polled for source
   readiness, but reliable room-level monitoring cannot be validated yet.
4. SE selector exposure may not include every term/type; filtered or missing
   cards are not proof of no inventory. A new selector layout fails closed.
5. Browser shutdown/sleep, network failures and anti-bot challenges create gaps.
   There is no unattended server or guaranteed alert latency.
6. Historical storage keeps the existing 2 MB/monitor budget; it does not silently
   truncate. Long-running data needs a retention/export strategy later.
7. No next provider is added now. First complete an installed-extension soak test
   and live positive-path validation for these targets. After stability is shown,
   evaluate Holland2Stay's official access/availability model as a separate phase;
   do not assume its allocation is speed-based.
