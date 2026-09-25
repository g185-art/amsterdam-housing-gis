# Six-property monitoring migration — 2026-09-23

Scope: OD South East, OD Diemen, SE Minervahaven, Xior Brinktoren,
Karspeldreef and Naritaweg only. Existing OC history must remain readable.

Existing architecture: MV3 dedicated browser tabs, DOM provider adapters,
serialized background scheduler, independent notification transport and historical
reducer/repository, GIS read model joined with canonical static building data.

Debt: provider and monitored-building identities are conflated; target names and
GIS health readers assume two providers; alert fingerprints include unstable URLs;
Diemen uses a table rather than the existing South East card layout. Floorplan
absence cannot establish that a specific unit was booked.

Implementation gates:
1. Verify OD pages; implement table/card discovery, stable identities and price
   parsing; test both OD adapters before changing the active scheduler.
2. Inspect and implement the current Minervahaven booking flow.
3. Run parser, historical, background and notification regressions.
4. Inspect Xior's official room types and available rooms for the three buildings;
   implement and test isolated adapters.
5. Switch the active target registry to the six verified properties, preserve OC
   archives, join health by building in gis.html, and show unknown when offline.

No fabricated endpoints, automated application, queue or challenge bypass. A
source requiring inaccessible authentication remains explicitly unconfigured;
passing synthetic tests alone does not establish live monitoring capability.

## Implementation outcome

Steps 1–5 have code and regression coverage. Existing OD/OC history is retained;
the active scheduler now contains exactly six target keys. Public OD and SE
pages were inspected, along with Xior unavailable responses. Brinktoren has no
published selector, and Xior positive inventory remains fixture-tested only.
Installed-extension verification and continuous observation are outstanding, not
implied by the passing offline suite. See six-property-monitor-report.md.
