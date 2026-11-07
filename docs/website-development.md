# Standalone housing website

The default `npm run dev` entry now serves `index.html`: a housing directory, map,
full building details, monitoring status and retained history. Extension pages
remain at their existing paths. The GIS page links back to the website.

## Local development and review

Use Node 22 or newer. Opening the checked-in website needs no package installation:

```sh
npm run dev
```

Open the root address printed by the server. Leave the terminal running. For a
building detail, use the root address followed by `#/buildings/domain-diemen`.
Hash routes support direct links and refresh without server rewrite rules. This
also works when hosted below a directory, such as `/housing/`.

Install the locked dependencies for tests and regenerating the static catalog:

```sh
pnpm install --frozen-lockfile
npm run build:website
npm test
npm run test:website:browser
```

The browser acceptance runner uses Playwright Chromium. Install it with
`pnpm exec playwright install chromium` if needed, or set `CHROMIUM_PATH` to a
compatible installed Chromium executable. In the cloud development environment,
`CHROMIUM_PATH=/usr/bin/chromium npm run test:website:browser` was used.

The new site does not start monitoring when opened. It reads V0 only. Existing
extension/dashboard pages retain their existing controls and behavior.

## Data ownership and boundaries

`model/website-client.js` is the public website consumer boundary. It provides:

- `readCatalog()`: versioned static directory, available without Chrome.
- `readLive()`: validated, read-only V0 from the existing `readV0()` client or a
  configured endpoint. Failure rejects; the UI displays unavailable information.

`website/catalog.json` is generated, not a hand-maintained data source. Run
`npm run build:website` after canonical GIS export changes. `npm run check:website`
(and `npm test`) detects drift. The generator uses the existing `projectV0` for
Building entities and copies a whitelist of existing profile facts. It imports
registry/projection code only at build time. Browser UI modules import no provider,
parser, monitor configuration, private storage or reducer code.

The catalog deliberately contains **no MonitorStatus, observed RoomType, Listing
or HistoryEvent rows**. It cannot manufacture a disconnected monitor or empty
history. All dynamic entities come from the V0 consumer. Static profile room
cards are explicitly labeled documented room types, retain their source identity,
and are not represented as observed V0 room types or available listings.

V0 is frozen and does not contain all static profile facts. The following
supplement is explicit, generated, and kept outside the five-entity V0 snapshot:

| Static profile supplement | Canonical source | Why it exists |
| --- | --- | --- |
| allocation mode and source | generated GIS property fields | not on V0 Building |
| documented room catalog, furniture, capacity, area | existing `room_types` | V0 RoomType is observed identity, not static catalog |
| service costs and explanatory note | existing building profile | not on V0 Building |
| fact source dates, rent provenance, lifecycle | existing building profile | V0 lacks fact-level provenance |
| monitor-supported flag, provider display metadata | canonical registry | capability, never a live status |

No new building IDs, room IDs, eligibility or allocation rules are inferred.
Profile prose retains its recorded language and is marked as source text. UI copy
is centralized in `website/messages.js` in English, Simplified Chinese and Dutch.
Unknown facts remain unknown. Archived providers are excluded by the registry's
`showInPrimaryUI` flag by default and can be included explicitly.

### Contract follow-up for the data owner

A future version can standardize fact provenance, static room descriptions,
application steps, allocation and cost semantics. This implementation does not
change frozen V0. There is also **no full inventory coverage flag in V0**: an empty
set of `current_available` observations cannot establish that a building has no
vacancies. The website says “No confirmed available listings in this snapshot,”
not “zero available homes.” Missing or unverified observations show unknown.

All four V0 trust states are rendered as supplied. They are not reclassified
based on a successful request. Current availability additionally expires against
the current browser clock and the supplied freshness threshold. Reads refresh
every 60 seconds and when the page becomes visible; failed reads clear the live
snapshot. No earlier snapshot is presented as current after disconnect.

## Extension and Cloud connections

The existing extension bridge supports the **root path on its trusted local
origin and port 8765**, plus legacy GIS/dashboard paths. New details use fragments
on the root path, so no bridge authorization is broadened. The extension must be
installed and updated in the same Chrome profile. Without it, the site works as a
static directory. A direct `/index.html` path is not an authorized bridge path;
use `/` for optional extension data. Never widen bridge origins to arbitrary
public sites to make a deployed website connect to visitors' extensions.

For a future public V0 service, set `v0Endpoint` in `website/config.json` before
building. It may be a same-origin relative endpoint or an HTTPS endpoint with
appropriate CORS. It must return the complete V0 snapshot, including valid
entities and joins. Do not place API secrets in this file. With no endpoint,
`readV0()` is the only optional dynamic source. Config/read failures are visible
as monitoring unavailable, while the catalog remains accessible.

The current cloud API routes are **not** a V0 endpoint. A backend adapter and
production freshness/coverage validation are still required. Browser tests use
clearly synthetic V0 fixtures solely to verify endpoint substitution, all four
trust states, pagination and failure behavior; these fixtures are not deployed.

## Static deployment artifact

```sh
npm run build:website
```

Publish `work/website-dist/` to a static host. It includes only the website,
public consumer modules, generated catalog and local Leaflet assets. It excludes
extension manifests/background scripts, providers, tests, private profiles,
credentials and monitoring storage. No backend build process or runtime npm
packages are needed to serve these files. Do not publish the entire repository.

The basemap uses the existing PDOK service. Allow browser HTTPS access to
`service.pdok.nl` and retain attribution. If tiles fail, the website explains the
failure and keeps markers, lists and details available. The default dev server
remains bound to loopback; this change does not expose a public service.

## Verification and limits

- `npm test`: website unit tests, dev-server requests/restart, existing contract,
  provider, extension and UI regressions, Python GIS tests and export consistency.
- `npm run test:website:browser`: actual Chromium desktop/mobile flows; search,
  archived/provider filtering, marker selection, details and direct refresh,
  all three languages, 320px/390px overflow, disconnected states, mocked tile
  failure, synthetic V0 states, complete pagination, bad-response recovery,
  catalog retry, and built-artifact hosting below a subdirectory.
- Browser artifacts are written to ignored `work/website-verification/`.

Live provider collection, real installed-extension integration on the user's
machine, successful external basemap fetching in the restricted cloud environment,
production V0 hosting, notification delivery and public deployment are not proven
by these tests. In the development cloud, PDOK access returned a proxy 403;
the failure presentation and marker/list behavior were verified.

## Follow-up usability fixes (2026-10-29)

Windows users can double-click the root `Start-Website.cmd`. It changes to its own
folder (including a different drive or a path containing spaces), checks Node 22+,
and runs the server with `--open`. The server attempts browser launch only after
it is listening. Error messages stay visible; closing the terminal stops serving.
The Windows shell/browser launch cannot be executed in our Linux test environment;
confirm that step on a Windows machine. The ordinary `npm run dev` path remains.

The directory now retains static catalog Building facts and their matching profile
provenance when live data is empty or covers only some buildings. New live-only
buildings may be added by their canonical IDs. Monitoring, listings and history
remain sourced exclusively from live V0; no static values become live availability.
A missing monitor row is explicitly unknown, not proof that monitoring is unsupported.

Background rendering preserves map camera, search focus/selection, expanded history
and scroll position. Expired data still loses its availability claim. Browser tests
exercise these behaviors using an injected V0 endpoint and an empty live catalog.

`work/website-dist` is disposable generated output: builds clear it before copying
an explicit website file list. Do not store manual edits there. Deploy configuration
belongs in source `website/config.json`, not in the output folder. Tests verify old
output files and unlisted source files do not appear in a rebuilt artifact.

## V1 unified navigation

Explore Housing, Map, Availability, History and Alerts use the same website.
History reads the V0 snapshot and distinguishes disconnected data from an
empty history. The legacy extension history page remains available directly.
Local dashboards link to the website History view. Alerts links to the local
subscription console only in local development. Public builds explain that
subscriptions are unavailable and exclude the Monitor Console and Validation.

Keep internal tooling on a trusted local or authenticated deployment.
Hiding links does not enforce access control. The static build uses the
explicit file allowlist and has extension fallback disabled.
