# Amsterdam Housing Intelligence V1 Beta readiness

This branch starts at the reviewed Step 4 commit
`fb4cfc24d364434d91a2e3dccf87445374a1ae66`. Its ancestry includes the unified
website, frozen V0 consumer, Cloud pilot, Gate A/B staging configuration,
application evidence and application assistant. Step 5 changes the website and
Gateway boundary; it does not change the V0 contract, migrations, collectors,
Worker or legacy operator consoles.

| Surface | Beta behavior | Boundary |
|---|---|---|
| Explore Housing and building detail | Static directory, sourced room types, filters and official links | Advertised rents and room types are not live offers |
| GIS map | Building markers and optional PDOK basemap | Missing tiles fall back to markers/directory; locations are not vacancies |
| Availability | Same-origin V0, conservative freshness/trust checks and disconnected state | Unqualified, stale, failed and offline targets are never promoted to available |
| History | Read-only V0 observations, filters and empty/disconnected states | Timestamps are observations, not official release or rental times |
| Alerts | Public status page explains that subscriptions are not available | Existing operator Email relay remains outside the public artifact |
| Application information | Five targets, field-level official sources, review dates and uncertainty | Published fees are informational; verify exact terms before paying |
| Application Assistant | Local budget and room preferences, checklists and self-reported progress, EN / zh-CN / NL | No account, cross-device sync, notification enrollment, documents, payments or submission |
| Cloud API and PostgreSQL | Read-only V0 and existing private migration/persistence model | PostgreSQL and internal API must remain private |
| Gateway and Worker | Gateway serves explicit static artifact and proxies exact GET /api/v0; Worker can stay stopped | No provider polling is part of Beta verification; live collection remains off while ACQUISITION_POLICY.md is pending |

## User state and privacy

In-site navigation preserves the in-memory draft. Closing or reloading with
unsaved changes requests the browser's standard warning when supported; it
cannot prevent loss on process termination or on mobile browsers that suppress
the prompt. Save is explicit. Deselecting a building hides its checklist and
sets the optional `paused` flag on that local record; reselecting restores the
same checklist, room and progress, including after reload. This is an additive
change to local schema version 1. Reset asks for confirmation and clears both
selected and hidden building records, without affecting language or unrelated
local data. Avoid using an older assistant build on the same origin after
saving paused targets; it does not interpret the pause flag.

Preferences stay within the same browser profile and origin; there is no
automatic migration from localhost to Railway HTTPS. Shared browser profiles
can expose local preferences to other users. Storage exceptions and corrupt
records are reported, and future versions are not overwritten without an
explicit reset. Checklist completion and submitted/response statuses are
user reports. Neither modes nor budgets authorize a legal action. OurDomain
Diemen remains manual-only; no provider application automation is implemented.

Public output excludes the local extension bridge, local V0 client, provider
adapters, consoles, subscription records and environment files. The production
Gateway restricts browser scripts and connections to the same origin and
permits PDOK images for maps. Map tiles are an external request and reveal
standard connection metadata to the tile service; they contain no saved
preferences. No service worker is registered for the public site. Static
responses revalidate; V0 responses use no-store.

## Build and controlled staging

Use Node 22+ and install locked dependencies. Run `npm test`,
`npm run check:website`, `npm run test:website:browser`, and build with
`WEBSITE_V0_ENDPOINT=/api/v0 npm run build:website`. Output is
`work/website-dist/`; do not publish the repository, extension directory or
generated test reports. With that build in place run
`node tests/staging-gateway.mjs`. Run the isolated DB test with
`CLOUD_LIVE_SMOKE=0 npm run test:cloud:postgres`.

For a separately approved Railway rehearsal, use `staging/Dockerfile`, which
builds the same-origin output and copies only that artifact and the Gateway
runtime. Keep PostgreSQL and API private, use the existing private
`API_ORIGIN` and leave Worker offline (or explicitly set
`MONITOR_TARGETS=""`). A Gateway-only HTTPS URL may be created only for the
approved duration and removed afterward. Verify domain scope, the five
details, API 503 and recovery, public route denials, and actual shutdown.
Follow [the staging runbook](v1-railway-staging.md) for startup order and
limits; do not treat Gate B's previous temporary approval as authorization
for a new deployment.

## Remaining qualification

The [cloud pilot evidence](v1-cloud-pilot.md) records historical HTTP 403 for
both OurDomain targets, an HTTP 200 without the expected structure for
Minervahaven, and HTTP/headless 403 with unqualified positive parsing for both
Xior targets. These are retained blockers, not fresh live measurements. No
target is qualified for a live cloud inventory claim. Step 3 fee/eligibility
conflicts, Xior allocation and refund details, and unit-specific terms remain
open. Official public guidance was link-checked only, without booking,
sign-in or stock probes. A controlled, read-only Beta is the recommended next
scope after review and fresh deployment authorization; continuous monitoring,
notifications, payments and automated applications are outside that scope.
