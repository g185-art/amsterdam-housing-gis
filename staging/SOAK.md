# Private synthetic soak

Build from the repository root with `docker build -f staging/soak.Dockerfile .`.
The image starts with `node staging/soak.mjs` and serves the private test
website and same-origin frozen V0. No supplier or mail credentials are needed.

In Railway, select the existing staging project, create an **empty** environment
named `fixture-soak`, and add a private PostgreSQL service with a persistent
volume and database name `ahi_fixture_soak`. Configure the database name at first
initialization. Add the app from this exact reviewed commit, set the Dockerfile
path to `staging/soak.Dockerfile`, and keep public domains and database TCP proxies
disabled. Use an authorized private network client or Railway SSH to inspect
the service. Do not reuse the old environment named production.

App variables:

| Variable | Value |
|---|---|
| AHI_FIXTURE_SOAK_ENABLED | true |
| SYNTHETIC_DATABASE_URL | Railway private PostgreSQL reference pointing to ahi_fixture_soak |
| HOST | :: |
| PORT | 8080 (or the provisioned platform port) |

Select one replica, disable sleeping, set Restart Policy to Always where supported,
and set Healthcheck Path to `/healthz`. That endpoint reports the last persisted
synthetic success and returns 503 when evidence is stale. Railway deployment
health checks do not replace periodic uptime checks. Inspect `fixture_cycle`
records, the health endpoint and the private `/api/v0` responses. Record an initial
run, restart once, verify that the previous database timestamp survived and that a
later autonomous cycle advances it, then record the first and last evidence of
the 24-hour soak. The website polls V0 every minute when visible.

Emergency stop: stop/remove the app deployment from the fixture environment and
set `AHI_FIXTURE_SOAK_ENABLED=false` before any subsequent deploy. Retain the
private database volume for evidence. Do not rotate or remove shared credentials.
