# Public Beta foundation — review candidate

This branch prepares delivery; it does not deploy a public service or prove 24/7 collection.
The frozen Housing Data Contract V0 and local Email subscription/FIFO behavior remain unchanged.

## Shared read boundary

`GET /api/v0` on the existing cloud API returns exactly `contractVersion`, `buildings`,
`monitorStatus`, `roomTypes`, `listings`, `history`. Configure `DATABASE_URL` securely,
run the existing migrations/seed and start `node cloud/api.js` as documented in
[cloud architecture](cloud-architecture.md). No collector starts during a read.
Database/projection failures return HTTP 503, never an empty successful inventory.
The current API listens on its configured port (default 3000); this is not a deployed URL.

The projection reads one repeatable-read, read-only PostgreSQL snapshot. Canonical
static building data is retained alongside matching stored building records. Existing
monitor history owns observed listings/room types and event identities. Static seed
room types are not promoted into observed inventory. Cloud BECAME_* event aliases
are omitted in favor of their original reducer events; stored records are not rewritten.
Provider-native identifiers and original values remain in V0 source fields.

No cloud target is currently qualified for VERIFIED. Fresh healthy samples remain
EXPERIMENTAL until source and deployment evidence is reviewed. Known failures/expired
samples are ERROR; inactive or absent targets are OFFLINE. UNKNOWN remains UNKNOWN.
The implementation can represent VERIFIED, but tests granting qualification are synthetic.
The full history snapshot is bounded at 64 MiB after projection; pagination/retention and
large-dataset memory limits are not production-qualified.

## Public website artifact

Run `npm run build:website`. Publish only `work/website-dist/`, never the repository
root or local relay. The build cleans this generated directory and copies an explicit
public-file allowlist. It excludes .env, subscription stores, credentials, collector
internals and operational extension pages.

Default output is static-only. To connect a reviewed API:

```sh
WEBSITE_V0_ENDPOINT=/api/v0 npm run build:website
```

An absolute HTTPS endpoint is also accepted. Same-origin reverse proxy routing is the
recommended deployment arrangement; the current API does not provide cross-origin CORS.
The build rejects URL credentials, query strings and fragments. This endpoint is public
configuration, never a place for tokens. Public artifacts disable extension fallback,
including when previewed locally. Source localhost pages retain their existing trusted
local extension path. Public pages retain Atlas/Live Status/History views; local
operational-console navigation is omitted because those pages are not in the artifact.

## Verification and release gates

`npm test`, `npm run check:website`, `npm run build:website` are configured in
`.github/workflows/ci.yml` with Node 22, Python 3.12 and frozen pnpm dependencies.
No secrets, live provider calls or real email are required. Hosted CI must still run on
GitHub; local success is not evidence of a green Actions run. Browser verification uses
`npm run test:website:browser` with installed Playwright Chromium or `CHROMIUM_PATH`.
The isolated PostgreSQL check is `node tests/cloud-postgres.mjs`; do not enable
`CLOUD_LIVE_SMOKE` for deterministic regression checks.

Remaining release gates: approved hosting/domain, HTTPS routing, production database,
Linux/container validation, sustained worker/source reliability, operational alerting,
backups and retention. Historical provider failures are recorded in cloud architecture;
this sprint did not retest live providers or establish new VERIFIED monitors.

## Email migration boundary

The existing local Email relay/subscriptions/verification/FIFO remain intact; no test
email is sent by this sprint. Do not expose port 8767 as a production service.
Before public Email launch, review backend-owned persistent subscription/delivery state,
verification/unsubscribe URLs and allowed origins, secret provisioning, durable retry
and idempotency across restarts/replicas, dispatch ordering and rate limits, and access
controls for delivery triggers. The website must never receive provider secrets.
These are migration requirements, not implemented cloud Email delivery claims.
WhatsApp is deferred and its branch is untouched.
