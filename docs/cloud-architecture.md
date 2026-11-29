# Cloud monitoring foundation (not deployed)

## Current source audit

The extension previously supplied browser tabs, alarms and Chrome storage. Its adapters (`providers/index.js`) and history reducer already have no Chrome API dependency and are imported directly by the cloud worker. Parser code is not copied. The extension remains a local/debug/backup tool and is unchanged in this migration.

| Target | Existing acquisition | Cloud path | Authentication | Current evidence |
|---|---|---|---|---|
| OurDomain South East | Browser DOM floorplan cards; same-origin HTML fetch for observed unit links | HTTP collector; optional headless only for legitimate rendering needs | No account used for public availability; site verification may intervene | Direct HTTP returned 403 on 2026-09-25; cloud data access UNVERIFIED |
| OurDomain Diemen | Browser DOM table; same-origin HTML unit page | Same shared adapter with its distinct selectors; HTTP collector | No account used; session/challenge may intervene | Direct HTTP returned 403; prior browser unit capture does not prove cloud access |
| Student Experience Minervahaven | Public HTML/DOM advertisement cards and academic terms | HTTP collector, not automatically a browser | No login used for published advertisements | HTTP 200, but current response lacks a verified Minervahaven selector/cards; parser_error, not zero availability |
| Xior Karspeldreef | JavaScript-rendered booking DOM after official `yardi_room_availability` AJAX request | Headless Chromium invokes the existing adapter's read-only prepare/parse flow | No rental account used; Turnstile/site session can block unattended operation | Direct HTTP 403; isolated headless Chromium also returned 403; live-positive branch remains UNVERIFIED |
| Xior Naritaweg | Same official JS/AJAX flow, own room types and property context | Headless Chromium | Same caveat | Direct HTTP 403; isolated headless Chromium also returned 403; live-positive branch remains UNVERIFIED |

The Xior endpoint is `https://www.xiorstudenthousing.eu/wp-admin/admin-ajax.php`. Its official page submits `action=yardi_room_availability`, property/type/semester identifiers and a site-issued verification token. We do not independently replay this token or bypass a challenge. Exact public target URLs come from the existing canonical registry, not another provider list.

Minervahaven's 2026-09-25 direct response contained `filterForm` but its short-stay selector listed Granada and Madrid, with no studio cards. This is insufficient to confirm Amsterdam inventory or infer that no studios exist. It does not establish that a headless browser would solve the problem.

All five adapters are callable from Node/headless Linux in code; NONE is advertised as verified 24/7 Linux production access. HTTP 403 is not automatically retried using a different fingerprint, proxy or browser. No authenticated rental session, stealth plugin, CAPTCHA solver, or automated application is implemented.

## Minimal architecture

`official provider → cloud transport → existing adapter → existing history reducer → PostgreSQL transaction → read-only API`

- `cloud/config.js`: active targets imported from the existing registry; environment controls enablement, transport and interval. Defaults: OD 60 seconds, SE 90 seconds, Xior 120 seconds; minimum 60 seconds. These are runtime settings, not acquisition authorization. Real-source collection remains disabled while ACQUISITION_POLICY.md is pending human authorship.
- `cloud/transport.js`: direct HTTP parsed with LinkeDOM; headless Chromium only for configured dynamic targets. Fresh isolated browser contexts; no user's Chrome profile. Bounded requests and graceful close; failures remain errors/unverified.
- `cloud/worker.js`: always-on process, independent target loops. Persisted next-check times; failed checks back off to three intervals (maximum 15 minutes). Not a cron job.
- `cloud/store.js`: per-target PostgreSQL advisory lock covers request + storage. Multiple worker processes cannot sample the same target concurrently. State, observations and events commit atomically. A restart loads the persisted reducer state and next-check time.
- `cloud/api.js`: reads data; it does not start monitoring or depend on Chrome.

SIGTERM/SIGINT stops new cycles and cancels pending transport operations. A crashed worker releases its database session lock; the next process resumes from committed state. API freshness checks mark old healthy samples unverified when no worker is checking them. Empty API availability always includes target health and `coverage_verified`; consumers must not interpret an unverified empty array as confirmed no availability.

## Database

`cloud/migrations/001_initial.sql` creates additive, idempotent tables:

- `buildings`: canonical building ID, provider and static attributes (JSONB).
- `room_types`: canonical building association and nullable native type ID; unique building/native-ID pairs.
- `listings`: existing stable listing IDs, native type association, normalized data and uncertainty timestamps.
- `availability_observations`: per-run listing snapshots; composite primary key prevents duplicate insertion.
- `monitor_runs`: UUID, target, time, health and request/parser diagnostics, including failed runs.
- `monitor_state`: status, last check/success, next check, last error, counts and durable reducer state.
- `availability_events`: unique existing deterministic event IDs; transactional deduplication.

Existing events are preserved, with `BECAME_AVAILABLE` and `BECAME_UNAVAILABLE` aliases added in cloud persistence. PRICE_CHANGED and AVAILABILITY_DATE_CHANGED retain their existing semantics. Missing records only imply unit removal when the adapter confirmed a complete unit-type response; parser/network errors do not remove inventory. No notifications or credentials for notification services are added.

Source geometry remains canonical WGS84 `[longitude, latitude]`. PostgreSQL does not require PostGIS for this phase. Extension history is not silently migrated into PostgreSQL; the stores remain separate. Observation retention/archiving and large-scale history pagination are future work.

## API contract

- `GET /api/health`: database connectivity (not proof every provider is healthy).
- `GET /api/monitor/status`: each target's required health fields and freshness-adjusted state.
- `GET /api/buildings`: five current target buildings with canonical static profiles.
- `GET /api/buildings/:id`: one profile, or 404.
- `GET /api/listings?building_id=...&limit=100`: latest stored records, including historical/uncertain states.
- `GET /api/availability?building_id=...&limit=100`: freshly confirmed available records, target health and coverage flag.

Limits are capped at 500. Room-type and unit records remain distinct via `entity_type` and `monitoring_level`; do not sum them as apartment inventory. Routes are read-only, return public housing data and expose no control or secret endpoints. No broad CORS policy is enabled; future website integration should use a same-origin reverse proxy. GIS/front-end files are unchanged; the API is prepared for consumption, not silently wired into the existing extension website.

## Local operation

Prerequisites: Docker Engine/Desktop and Docker Compose.

```sh
cp .env.example .env
# Edit POSTGRES_PASSWORD to a generated URL-safe password.
docker compose up --build -d
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:3000/api/monitor/status
docker compose logs -f worker
```

Do not commit `.env`. PostgreSQL has a persistent named volume and no public port. API binds to localhost port 3000. `docker compose stop worker` stops source polling; `docker compose start worker` resumes it. `docker compose down` stops services while retaining the database volume; do not use `down -v` unless intentionally discarding this database.

Without Docker, with a separately available PostgreSQL and Node 22+:

```sh
pnpm install --store-dir work/pnpm-store
node node_modules/playwright/cli.js install --with-deps chromium
# Set DATABASE_URL in .env
node --env-file=.env cloud/api.js
# separate terminal:
node --env-file=.env cloud/worker.js
```

For deterministic tests: `node --test tests/cloud.test.mjs`. For an isolated real PostgreSQL test: `node tests/cloud-postgres.mjs`. The optional development-only embedded-postgres package needs its platform package postinstall symlink setup approved during installation; it does not modify a system database. On Linux/root CI use an external test PostgreSQL rather than enabling OS-user creation. `CLOUD_LIVE_SMOKE=1 node tests/cloud-postgres.mjs` additionally starts and restarts the real worker against current SE HTML; this is not an assertion that inventory is available.

## Verification evidence and boundaries

- Real local PostgreSQL tests exercised migration, seed, transactional writes, API reads, locks, restart deduplication, price/date/removal events and failure preservation.
- A separate `cloud/worker.js` process checked the official SE endpoint twice across restart and persisted `parser_error` both times. It had no Chrome extension API or user-browser dependency. This proves independent scheduling/persistence, not successful current SE inventory extraction.
- Two isolated headless Xior checks on 2026-09-25 also returned HTTP 403. This confirms the cloud browser transport can launch locally, not that provider access works.
- No user Chrome session was closed or modified. Isolation was established by running the worker as a separate Node process without extension APIs, not by claiming a browser UI action that did not occur.
- `scripts/audit-cloud-http.mjs` records one HTTP audit of each exact canonical source in `work/cloud/http-audit.json`. These are local source checks, not Railway/Linux evidence.
- Docker is not installed on the current machine, so the image/Compose stack has NOT been built or run here. Docker files are deployment preparation, not a verified Linux release.

## Railway preparation — do not deploy yet

Create three services when deployment is later authorized:

1. PostgreSQL with persistent storage, private network only.
2. API built from `cloud/Dockerfile`; start `node cloud/api.js`; set `DATABASE_URL` using Railway's PostgreSQL service reference and `PORT`; health check `/api/health`; expose only this service when needed.
3. Worker from the same image; start `node cloud/worker.js`; same private `DATABASE_URL`, MONITOR_TARGETS and per-target variables from `.env.example`. Always-on single replica, restart on failure, no cron schedule, no public domain and no HTTP health-check route. Observe persisted monitor status for heartbeat/freshness.

Allow enough memory for Chromium; start worker capacity conservatively and measure before sizing. Disable scale-to-zero/serverless sleeping for the always-on worker where those options exist. A second worker is lock-safe but not necessary initially. Use the same target configuration on replicas.

Official references: [Railway Compose migration](https://docs.railway.com/guides/docker-compose), [PostgreSQL](https://docs.railway.com/databases/postgresql), [private networking](https://docs.railway.com/networking/private-networking), [Playwright browser installation](https://playwright.dev/docs/test-cli).

## Deployment blockers

Historical source observations: OD/Xior HTTP 403, site verification, missing SE Amsterdam structure and no verified live-positive Xior unit evidence. The prior source-qualification workflow is retired; these observations remain evidence, not authorization. Headless Linux image validation, continuous-run verification and production resource sizing/backups/retention are technical deployment work. No deployment or notification integration has occurred.

Verification artifacts: `work/cloud/http-audit.json`, `work/cloud/browser-audit.json`, `work/cloud/postgres-verification.json`. Broad regression: 64 Node tests, 10 Python GIS tests, 13 legacy parser checks and legacy background/profile checks passed. Later disabled-target configuration checks were rerun separately.

## Public Beta V0 consumer projection

`GET /api/v0` now supplies the complete frozen consumer envelope via `cloud/v0.js`.
It reads a consistent transaction and preserves the existing stored stream; it does not
start workers, alter history, or qualify monitors from HTTP success alone. Static
`room_types` seed identities and duplicated BECAME_* aliases are not separate V0
observations/events. See [Public Beta foundation](public-beta-foundation.md) for exact
trust, static-build, failure and production-release boundaries. Earlier test counts and
live-provider observations above are historical evidence, not current qualification.
