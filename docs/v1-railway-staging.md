# Railway staging preparation and approval gates

Use Railway Hobby in EU West Metal, Amsterdam (`europe-west4-drams3a`),
subject to workspace availability. Pin the reviewed staging branch and SHA.
Confirm the workspace has no existing conflicting project before creating
anything. Disable GitHub automatic deployments and preview environments.

| Service | Build and start | Configuration, health and persistence |
|---|---|---|
| PostgreSQL | Railway PostgreSQL with a persistent volume, PostgreSQL 17 where available | Private DNS, no TCP proxy or public URL, platform-generated credentials. Retain the volume across deploys. Check readiness with pg_isready. |
| API | Repository root, cloud/Dockerfile, node cloud/api.js | Private DATABASE_URL reference, PORT=3000, HOST=:: for dual-stack listening. Private /api/health deployment probe. Existing migrations run on startup. No public domain. |
| Worker | Repository root, cloud/Dockerfile, node cloud/worker.js | Private DATABASE_URL reference. Set MONITOR_TARGETS explicitly empty. One replica, no public domain, no HTTP health probe. Check worker_started and empty enabled list in logs. |
| Website gateway | Repository root, staging/Dockerfile, node staging/gateway.mjs | API_ORIGIN=http://api.railway.internal:3000, Railway PORT and image HOST=::. GET / for deployment readiness. No database credentials or volume. Temporary HTTPS domain only after Gate B. |

For application services select the Dockerfile explicitly in the service build
settings and use Always restart on Hobby. Railway health checks gate deploys,
so separately check uptime, latency, API 503, DB storage, worker restarts and
freshness. Keep DB and API running for the pilot. Keep Worker idle initially.
A separate static-only host cannot assume the Railway private API is reachable.
Railway terminates public HTTPS, then the gateway serves the artifact and proxies
the exact GET /api/v0 request over the private network. Use private health
checks for API. Operational routes, relay port 8767 and direct database access
stay private. Test dual-stack DNS, TLS, routes and upstream failure in staging.

Locally, build with WEBSITE_V0_ENDPOINT=/api/v0 npm run build:website, then run
node tests/staging-gateway.mjs. The gateway defaults to loopback outside the
container. Its image serves only the generated website directory and has no
dependency on Extension storage. Validate frozen V0 in the existing client.
The gateway forwards no browser credentials and normalizes upstream failure
to 503. The Worker defaults to no targets if the variable is missing.

## Budget review

Hobby is a USD 5 minimum including USD 5 in usage credit. With Agent unused,
estimated pre-tax billing is max(5, metered usage). Rates are USD 10 per average
GB-month RAM, 20 per average vCPU-month, 0.15 per GB-month volume and 0.05 per
GB egress. Backup cost is incremental unique storage at the volume rate.

| Item | Low monthly USD | High monthly USD |
|---|---:|---:|
| Hobby base included in total | 5.00 | 5.00 |
| DB (0.35/0.65 GB, 0.02/0.06 vCPU) | 3.90 | 7.70 |
| API (0.20/0.35 GB, 0.01/0.04 vCPU) | 2.20 | 4.30 |
| Worker (0.15/1.10 GB, 0.005/0.20 vCPU) | 1.60 | 15.00 |
| Gateway (0.12/0.25 GB, 0.005/0.03 vCPU) | 1.30 | 3.10 |
| Volume (1/3 GB) | 0.15 | 0.45 |
| Egress (2/20 GB) | 0.10 | 1.00 |
| Backup (0.5/2 GB unique) | 0.08 | 0.30 |
| Total after credit | 9.33 | 31.85 |

These are assumptions, not observed usage or guaranteed limits. High scenario
illustrates later Chromium usage. USD 15 is plausible with collection disabled
and low traffic. Recommend an early USD 12 compute alert and review daily in
Workspace Usage against USD 15, with a USD 15 compute hard limit only if
Winston accepts that the workspace workloads, including DB, API, gateway
and Worker, can go offline. Verify the workspace meter and other services
before applying any threshold. Agent spending has a separate limit and
shares included credit. Keep Agent unused. No thresholds have been applied.

## Approval sequence

A. After explicit approval, create one staging project and four private
services above in Amsterdam. Authorize only g185-art/amsterdam-housing-gis
for Railway's GitHub App. Confirm Hobby billing and budget settings with the
owner before starting workloads. Configure private references and record
deployment IDs, health and disabled Worker evidence. Stop workloads if smoke
fails or usage exceeds the approved budget. Retain the database and snapshots.
Do not delete resources as a rollback. Redeploy the preceding reviewed image
only with collection still disabled and verify schema compatibility.

B. Obtain separate approval for the gateway's temporary HTTPS domain. Prove
GET / and static assets load, GET /api/v0 responds, and other API routes and
private artifacts are blocked. Check that public health responses and HTML
contain no secrets. Keep DB, API and Worker without public domains.

C. Obtain separate approval for one target, with written permission evidence,
interval, daily request budget including subrequests, resource estimate and
stop criteria. Start with a single observed sample. OD South East needs
floorplan and unit corroboration, OD Diemen needs table and unit corroboration,
SE Minervahaven needs correct property and academic-term inventory structure,
and each Xior building needs its own official property/room mapping plus
positive and empty response evidence. Compare to the official UI and retain
timestamp and sanitized evidence. Stop on challenge, 403 or unclear structure.
Only propose qualification after repeatable correct results. No target is
qualified by this preparation.

Schedule daily volume backups after approval. Railway snapshot restore stages a
replacement volume in the same project/environment and retains the old volume.
Review this operation separately before switching mounts. Use a logical dump
and disposable restore rehearsal to validate schema and V0 reads without
replacing the staging DB.

Official references: [Pricing](https://docs.railway.com/pricing/plans),
[cost controls](https://docs.railway.com/pricing/cost-control),
[Amsterdam region](https://docs.railway.com/networking/edge-networking),
[private network](https://docs.railway.com/networking/private-networking),
[domains and TLS](https://docs.railway.com/networking/domains/working-with-domains),
[volumes](https://docs.railway.com/volumes/reference),
[backups](https://docs.railway.com/volumes/backups),
[restart policies](https://docs.railway.com/deployments/restart-policy),
[GitHub deployments](https://docs.railway.com/deployments/github-autodeploys),
[health checks](https://docs.railway.com/deployments/healthchecks).
