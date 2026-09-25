# Single Atlas integration plan

Goal: implement the user's attached specification in the existing gis.html only.

Architecture: authoritative building JSON generates QGIS GeoJSON and a byte-identical packaged copy inside the extension. A portable registry loader and read model join OD/OC history by stable building_id; the Chrome service only reads history/state. Leaflet and existing panels remain.

Constraints: no new monitors, no booking or public deployment; no invented locations, prices or eligibility. Missing geometry remains null. No monitoring storage migrations. No new dependencies. Native execution in the existing non-Git workspace.

- [x] Inspect existing page, Leaflet, CSS, read model, history, exporter; run baseline.
- [x] Research all six providers and seed properties; retain official evidence and exact PDOK matches. Document exclusions and ambiguity.
- [x] Extend static schema and exporter tests, add automatic packaged GeoJSON parity check.
- [x] Add portable registry loader, building filters and observation join tests. Keep Chrome history I/O in service/client adapter.
- [x] Integrate registry markers, six provider colors/legend, eligibility filters, details panel and building list into existing design. No building coordinate literals in JS.
- [x] Run regression, export and browser checks, verify monitor files unchanged, write source/architecture/verification reports.

Failure cases to exercise: missing coordinates; malformed/missing registry; collocated OC/OD markers; stale or failed provider history; shared provider with unsupported building; unknown rent/eligibility; filtered selection; no duplicate geocoding or new provider monitoring.

Packaging: Chrome cannot fetch files outside its extension root. Exporter generates an identical copy at outputs/Amsterdam-Housing-Watch/gis/exports/student_housing.geojson. Custom output exports must not modify packaged assets. Default --check checks both copies. GIS UI fetches only packaged GeoJSON, never manual JS geography.

Status semantics: active means provider presents an operating location, not vacancy. student_only=null means insufficient evidence; false requires explicit mixed/general audience. Building availability_count remains null for floorplan observations; available_floorplan_count is separate. Imported history is never live availability.

Rulings: retain 3 verified project records without geometry rather than approximate their locations. Use explicitly labeled BAG address references within official compound addresses for SE; retain matched addresses and raw evidence. Independent review unavailable due resource limit; no independent-review claim. Browser tests found and fixed the pre-existing unattached circle bounds bug.
