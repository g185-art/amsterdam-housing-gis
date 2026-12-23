# AHI Internal Alpha · solo maintenance

Winston owns all three current priorities. No additional maintainer sign-off is a prerequisite. Preserve independent technical review and the release boundaries in AGENTS.md. See [private rehearsal](docs/internal-alpha.md).

- Delivery: local SQLite and private previews, with no provider calls. External delivery is unverified.
- Monitoring: South East and Diemen have separate observed-check metrics. Scheduled uptime still requires live evidence.
- Experience: building-specific links and mobile email management. No public deployment.

Internal Alpha 0.2 adds the [two-building desktop runbook](docs/alpha02.md), independent time-window reporting and shared preview limits. Live operations remain untested.

[Internal Alpha 0.3](docs/alpha03.md) stopped on an access restriction. South East produced one valid saved snapshot. Diemen and 72-hour coverage remain unverified. No automatic retry.

## Archived V1.0 Beta sprint status

Target: 2026-11-30. Evidence snapshot: 2026-11-28. This is a local integration candidate, not a public release.

| Workstream | Owner | Status | Evidence | Blocker | Next action |
| --- | --- | --- | --- | --- | --- |
| A — Monitoring and data | Winston (cloud controls), Ke (source qualification) | Cloud safeguards integrated in candidate; real collection OFF | PR #10 `b6536fe4083c6662a8c2006116173d5684e2b7d6`; successful Actions run `46107677513`; combined offline regression passed | No source-specific automated-access and republication approval; no independently verified live source | Ke identifies one permitted source and supplies evidence; founder approves exact target, URL, frequency and request budget before any live request |
| B — Website and GIS | Wang (UX/product review); Winston (current integration) | Portal CTA integrated locally; verification state is explicit; portal supports EN/zh-CN/NL | PR #11 `a6d2e5fcce9d5ece23711c1abaf3eee9451f9689`; ten browser acceptance groups passed; offline portal/API regressions pass | No approved live portal URL; no deployment authorization; Wang's visual/product sign-off pending | Review candidate; keep portal default-off until HTTPS portal is provisioned and explicitly approved |
| C — Email and infrastructure | Winston | PostgreSQL outbox/API integrated locally and default-off; no live email sent | PR #9 `24fbde2211985cf1a924da38ea538dbc8d8c401d`; successful Actions run `46107276671`; combined offline regression passed | Real cloud sending, approved test recipient, HTTPS/runtime provisioning and operational budgets not verified | After review, do private staging and one explicitly approved test-address delivery |
| Integration and QA | Winston / Review & QA | Local candidate assembled from PR #9 + #10 + PR #11 changes; regression, email portal, and browser checks passed | Base `161fe92952cfe896b380c91ea1862d8398fc574c`; candidate branch `sprint/v1-beta-integration-candidate`; full `scripts/test.mjs` exit 0 (Node, Agent, GIS); `tests/website-browser.mjs` passed all ten groups; portal/API/relay tests 16/16; independent portal fix review APPROVE | Candidate is not pushed or merged; PRs #9/#10/#11 remain Draft | Obtain Wang/Ke sign-off, then founder reviews integration before any remote update |
| Public Beta | Founder | BLOCKED; do not describe as a live-monitoring beta | Public release requires two authorized, independently verified live sources, persistent cloud observations, real email acceptance, soak evidence and explicit release approval | Gate C and public release approval remain absent | Ship only a clearly labeled Closed Beta if the founder approves the release surface; otherwise keep current E1 site unchanged |

## Safety state

- `QUALIFIED_CLOUD_TARGETS` remains empty and the scheduled monitor defaults to zero targets.
- No provider pages were contacted; no real email, payment or application was sent.
- PR #9/#10/#11 remain separate Draft PRs in GitHub. This local candidate does not merge them into the shared branch.
- No production deployment, Cloudflare/Neon configuration change, new paid resource or secret was created.
- Public Website and current E1 deployment remain unchanged.

## Candidate rollback

Discard the local `sprint/v1-beta-integration-candidate` branch or reset its unmerged changes after review. No production rollback is needed because nothing was deployed.

## Priority correction checkpoint

- The local sprint candidate adds a default-off supervisor that repeats the bounded scheduler, logs cycle heartbeats, backs off on failures and responds to SIGTERM. A managed host must configure restart policy. The supervisor rejects private pilot mode, which remains individually gated and one-shot.
- Independent monitoring is not currently verified as running. The last evidenced independent zero-target cloud acceptance is E2-B on 2026-11-13 (Actions runs 43421049587 and 43421478511). The temporary Cron trigger and runner credentials were removed. No current cloud execution completion time is established.
- Existing evidence records the Cloudflare E1 website, an empty test KV namespace, and a retained isolated Neon database with runner login disabled. Current control-plane state and availability of an approved Railway runtime were not verified. Keep the bounded scheduler as the first authorized pilot path. Consider a persistent service once a permitted source and an existing approved host are available.
- Zero real sources are qualified. No live pipeline test or cloud soak was started. The website consumed the isolated fixture gateway in QA. Current public inventory reception has not been verified.
- The homepage now opens on live listings with search, provider and status filters, compact results, observed facts, official links and a synchronized building map. Map, History, Buildings and Alerts remain accessible. Only evidenced building allocation guidance is shown. Unverified classification stays absent. The three supported languages remain available.
- Founder screenshots are in `work/website-verification/home-desktop.png` and `home-mobile.png`. The preview depicts the safe empty state. Browser acceptance uses isolated fixture V0 for the data path.
- Exact pilot release gate: obtain Student Experience written permission and founder approval for the Minervahaven URL, one GET per run, at most three runs at least 30 minutes apart in a confirmed two-hour UTC window on an isolated database. See the Gate C record for each provider, scope, and stop conditions. Any public republication requires separate approval. A real source and independent soak are pending. Two independent verified sources remain required for Public Beta.
- Closed Beta candidate only. Founder approval is required for a private deployment surface, access scope, and reuse of any existing hosting credentials. Antigravity independent acceptance remains pending. Review should cover empty and fixture populations, filters, freshness expiry, desktop/mobile layout and official links.

## Private cloud deployment checkpoint

- Candidate 4339b211 was verified and retained as an ancestor. The private soak image is `staging/soak.Dockerfile` and starts `node staging/soak.mjs`. It requires the dedicated `ahi_fixture_soak` database, emits synthetic cycle logs and serves health plus same-origin V0.
- Railway read-only inspection confirmed the existing staging project and PostgreSQL volume. The only environment is named production. All four services are offline and the old worker deployment is REMOVED. No new service, environment or database was created. The workspace plan and spend headroom require founder confirmation before starting a potentially billable soak.
- The connected Neon database answered a read-only query and has its existing monitor table. It is not the new fixture database. Cloudflare E1 returned 200 at the homepage and 503 at /api/v0. No Cloudflare configuration was changed.
- No cloud deployment address, cloud run logs or 24-hour soak start time exists for this revision. Local acceptance and the configuration checklist are in `tests/staging-soak.mjs` and `staging/SOAK.md`.

## Railway cloud execution checkpoint

- Confirmed workspace plan HOBBY via Railway API. Reported current usage $0.0079, estimated current bill $0.0081, and no workspace soft or hard usage limit.
- Created and verified the empty Railway environment `fixture-soak` (895a265e-1239-4c56-adc1-642c27c61c33) in existing project `amsterdam-housing-v1-staging` (20d87059-0047-43ce-b32f-6cd95b005cec).
- No app or database service has started in this environment. Founder confirmation of the metered 24-hour rehearsal cost is pending. Cloud deployment ID, endpoint, operational logs and soak start time are not yet available.

## Approved deployment attempt

- Founder approved the metered 24-hour fixture rehearsal. In Railway `fixture-soak`, the Postgres template deployed and Railway reported it online with `postgres-volume`.
- Railway rejected creation of the empty `fixture-monitor` service: `Free plan resource provision limit exceeded. Please upgrade to provision more resources!` The same workspace's API continued to report HOBBY. No app deployment was created.
- Stopped the test PostgreSQL deployment and verified Postgres Offline with its volume retained. The named fixture database was not initialized. No cloud monitor logs, private endpoint, or soak start exist yet.
- Recovery requires Railway to reconcile the workspace entitlement or an explicitly approved isolated alternative. The pre-existing staging environment and public deployment were untouched.

## Trial runtime recovered

- Railway customer API confirms Trial active, 9 days remaining on 2026-11-28, verified user, and approximately $4.992 remaining credit. The plan-limit record showed five services per project. The original project rejected a sixth service. A second Trial project was created but creation of either a database or an empty app returned the same provision-limit error.
- Reuse in the separate `fixture-soak` environment returned service not found. Deployment instead reuses the existing private staging project service `housing-worker` in its Railway environment labeled `production`. The service had no public domain. The old environment configuration was backed up locally with owner-only permissions. The previous database, API and gateway were left offline.
- The service uses the single-container fixture image and dedicated 500 MB volume `housing-worker-volume`, mounted at `/var/lib/ahi-fixture`. PostgreSQL serves the isolated `ahi_fixture_soak` database only on container loopback. It uses no Neon credential. The pre-existing test PostgreSQL and its separate volume were retained offline.
- Railway deployment `6c030888-8ea2-4c60-96b2-eaf8ef82798c` (upload from `a1a355e4ace07c78f1f422140aa1e771e5bd2e3f`) reached SUCCESS. The first verified HTTP cycle reported health/home/V0 HTTP 200, 2 persisted monitor runs and 3 events, and one fixture listing with 0 trusted current availabilities. Last success from the prior container was retained across the replacement.
- Railway SSH did not run the external probe because the CLI found no registered local SSH key. Evidence derives from Railway logs and the in-container same-origin HTTP probe. No public domain was added.
- The final deployment produced three autonomous fixture cycles at 11:26:39.627Z, 11:27:39.656Z, and 11:28:39.707Z on 2026-11-28. Its private HTTP gateway independently reported health/home/V0 at 200 after each, and the V0 successful observation timestamp advanced. PostgreSQL runs rose from 2 to 5 while availability events stayed at 3 and current availability stayed at 0. Raw filtered Railway logs: `work/cloud/railway-trial-cycles.log`.
- The Railway private endpoint is `http://housing-worker.railway.internal:8080/`, with `/healthz` and `/api/v0`. Verified an active private endpoint and no TCP proxy. Railway confirmed SUCCESS and stopped=false. External browser access and a cloud stale/failure injection are not yet verified.
- First measured resources: 124 MB current RAM, 179 MB observed max, 0.05 vCPU observed max, and 87 MB of 500 MB volume. Usage was within Trial and no plan upgrade or card was applied.
- The 24-hour Trial soak was started after the third autonomous verification at 2026-11-28 11:28:39.727 UTC (19:28:39.727 Asia/Shanghai). Earliest full-window check is 2026-11-29 19:28:39.727 Asia/Shanghai. The private fixture service remains running. Use Stop for this deployment only if necessary, retaining the volume. No real listing collection or email was enabled.

## Unified Closed Beta integration checkpoint

- Local branch `sprint/unified-closed-beta` preserves the listing-first candidate, incorporates scoped PR #5 canonical and evidence changes, and adds a private persisted monitoring endpoint. Feature reconciliation and five-property comparison are in `docs/unified-beta-reconciliation.md`.
- Actual Railway deployment was left running throughout the integration work. Latest observed sample 2026-11-28 11:40:40 UTC: 17 runs, 3 events, no current availability, health/home/V0 HTTP 200. The new UI has local isolated PostgreSQL/browser evidence only. Trial service quota and the protected observation window block the cloud cutover.

## P0 real-source integration

- GitHub and the local unified baseline resolve to `351e6973cd1f0a03abe555d30a6f156af8dd8751`. Cloudflare version `36646bdf-e911-4a28-864d-0f9f07648f71` and Railway deployment `aff4bb8f-ee66-4337-bdde-7b22a0325cc7` include the subsequent fixture telemetry changes from the local worktree. Preserve those changes. The Railway fixture run and public inventory configuration were not changed in this sprint.
- Minervahaven is the first candidate. The official FAQ confirms term-specific studio selection and FCFS booking. Retained HTML can test term and studio-type parsing, but it cannot establish current coverage or availability. No documented or authorized term catalog or availability feed was established.
- Private pilot now requires a single exact approved HTTPS source, explicit start and expiry within a two-hour window, a 30-minute minimum interval, one GET per job, and a 120-second job limit. PostgreSQL reserves up to three attempts per window before network access. A failed, incomplete, or interrupted attempt closes that window. Keep the platform kill limit and manually review each run before allowing the next.
- Local checks passed: 47 targeted regressions and 10 PostgreSQL integration checks with offline response fixtures. The independent review's hidden booking control and contradictory sold-out findings were fixed and covered. PostgreSQL checks cover persisted spacing, three attempts, interrupted reservations and expiry.
- Read access, private verification, continuous collection, republication and public inventory are pending. No provider listing endpoint or email was invoked. Production remains qualification-gated and Public Beta still requires two independent sources.
- Shortest next step: contact the official Minervahaven bookings team for a supported read-only feed, or written approval of the exact private pilot. A term-specific endpoint would require an explicitly approved URL and a separate adapter change. Setup and other source decisions are recorded in the Gate C runbook.

## Risk-based source qualification

- Gate C now evaluates a documented basis for each use. Individually negotiated permission is one basis, and necessary where the relevant access path requires it.
- Minervahaven remains first for a limited private trial. The owner reported provider approval; endpoint, runner, window, cadence and retention scope still need to be recorded. Both OurDomain legacy booking routes and both Xior cloud acquisition routes remain restricted.
- See the Gate C runbook for the five-property evidence matrix, comparator claims and proposed admission record. Existing acquisition, PostgreSQL identity, rate/window and public publication gates remain in place.
