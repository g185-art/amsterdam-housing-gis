# V1 staging deployment review

## Service boundaries

| Service | Configuration and connection |
|---|---|
| PostgreSQL | Persistent private volume. Compose publishes no database port. Use private DNS in staging and disable public TCP proxying. Back up separately and test restores to a disposable database. |
| API | Node 22 image, private DATABASE_URL and PORT. Startup applies migrations. GET /api/health checks DB connectivity, not source health. Expose only GET /api/v0 through the website's HTTPS edge. Keep health and diagnostic routes internal. |
| Worker | Same image with node cloud/worker.js. Private DATABASE_URL, explicit MONITOR_TARGETS and per-target intervals/transports. Keep one replica always on, with restarts and sufficient shutdown time. Empty targets starts an idle worker. |
| Website | Static work/website-dist built with WEBSITE_V0_ENDPOINT=/api/v0. Route that path to the private API on the same HTTPS origin. No API tokens, relay state or credentials belong in the artifact. |

Compose exposes API diagnostics on loopback only. The legacy availability route
uses extraction health and can return rows without cloud qualification. It is
not an appropriate public availability contract. Restrict the edge to the
exact V0 path and method, fail closed for other API paths, and keep the API
service private. Public static hosting needs no always-on process when the
host can securely proxy the API path. The database, API and enabled collector
should stay available continuously for the pilot.

## Collector review

| Target | Transport and adapter | Retained evidence |
|---|---|---|
| OD South East | HTTP, our-domain and RentCafe | Historical HTTP 403 |
| OD Diemen | HTTP, our-domain-diemen and RentCafe | Historical HTTP 403 |
| SE Minervahaven | HTTP, student-experience | HTTP 200 with missing target structure, recorded as parser_error |
| Xior Karspeldreef | Chromium, xior | HTTP and headless 403, positive extraction unqualified |
| Xior Naritaweg | Chromium, xior | HTTP and headless 403, positive extraction unqualified |

These observations come from cloud-architecture.md. No live retest is part of
this pilot. All five remain unqualified. HTTP requests have a 20-second
timeout, browser navigation 30 seconds, and selector waiting 15 seconds.
Targets use session advisory locks and persisted next-check times. Healthy
checks use configured intervals, failures use three times the interval capped
at 15 minutes, and worker exceptions pause for 10 seconds. Observations and
events use existing persistent identities and reducer deduplication. Review
provider failures, last success and freshness independently of API health.
Log service errors without DSNs, credentials, raw HTML or subscriber data.
Measure browser memory and shutdown behavior with in-flight checks on the
actual host before raising concurrency.

## Staging procedure after owner approval

1. Select Railway Hobby for a single operator, or Pro if the workspace needs
   team access. Approve billing, region, budget and project GitHub access.
   Pin the reviewed commit and use manual deploys. A VM running Compose with
   a TLS reverse proxy is an alternative if someone owns updates and backups.
2. Provision private PostgreSQL and persistent storage. Enable backups, restore
   one to a separate disposable DB and verify migration compatibility. Set
   database secrets via platform configuration. Scope service credentials and
   separate migration privileges before allowing public traffic.
3. Build the Node 22 image on Linux. Start API and Worker as separate services
   with private connectivity, using MONITOR_TARGETS empty initially. Verify
   /api/health and /api/v0 privately. Restart both services and verify records
   and scheduling survive. Confirm database and Worker have no public routes.
4. Build and inspect the static artifact. Publish behind a reviewed HTTPS
   edge serving the static site and forwarding only GET /api/v0. Test HTTP 503,
   offline browsing, contract shape and public denial of internal routes.
5. Keep MONITOR_TARGETS empty while ACQUISITION_POLICY.md is pending human
   authorship. The former target-by-target approval and qualification procedure
   is retired and archived. The technical runtime protections and historical
   source observations remain documented; Email and WhatsApp stay disabled in
   this pilot configuration.
6. Set spending alerts before enabling workers. Start with one replica and
   measured resource limits. Roll back by disabling collection and pinning
   the previous tested API/image and static artifact. Keep the DB volume.
   Restore to a separate database if data recovery is necessary and switch
   traffic only after verifying the restore.

Illustrative Railway Hobby estimate is $12–25/month with total average RAM
1–2 GB, CPU 0.08–0.20 vCPU, 1–3 GB storage and 5–10 GB egress. This is an
assumption-based estimate excluding tax, domains, external edge charges,
backups beyond assumed storage and mail. Pro has a $20 minimum. Measure
Chromium before relying on the range. [Railway pricing](https://docs.railway.com/pricing/plans)

## Email boundary

Keep the loopback relay private. Before public subscriptions, add backend-owned
persistent verification and subscription state, expiring hashed tokens,
rate limits, authorization checks and an unsubscribe path. Add a durable
delivery queue keyed by subscription and event with bounded retries,
provider idempotency, failure visibility and controlled replay. Use secret
storage, authenticated sending domain and explicitly approved test inboxes.
Public routes should expose only scoped subscription operations. Neither
Compose Worker nor the static artifact needs Email credentials.

## Evidence boundaries

CI includes PRs and feature/v1-* pushes with contents: read and no deployment.
Local tests use synthetic data and disposable PostgreSQL. Docker/Linux image,
hosted health, HTTPS, billing, backup restore and sustained provider behavior
remain staging gates.
