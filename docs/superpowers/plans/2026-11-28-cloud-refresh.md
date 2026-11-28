# Bounded cloud refresh implementation plan

Goal: reduce failure traffic and memory risk using existing PostgreSQL scheduling, without supplier requests or changing frozen V0.

Design decision: original implementation. Bound decoded HTTP response bytes, per-target attempts and scheduled aggregate requests; reject redirects/304 rather than inventing fresh inventory. Persist exponential failure backoff and valid Retry-After using existing monitor_state.next_check_at and monitor_runs. No retry loops, caching of inventory, bypass, source qualification, deployment or new service. User delegated implementation choices; no additional approval gate.

Files: cloud/refresh-policy.js owns pure limits/body/backoff helpers; cloud/transport.js consumes response budget; cloud/store.js persists next due; cloud/scheduled.js passes bounded job options; tests/cloud-refresh.test.mjs and tests/cloud-refresh-postgres.mjs prove offline behavior. Existing email/schema files stay with A/lead, including their independently implemented trusted DB runtime provenance hook. This B branch has no dependency on A's new module/migration.

- [x] Write failing offline tests for oversize streamed bodies, denied/redirect/rate-limit results, request ceilings and backoff reset/server deadline.
- [x] Implement helpers and transport; run targeted tests until green.
- [x] Persist consecutive-failure next due using existing database history; preserve email hook for A's separate integration.
- [x] Add disposable PostgreSQL scheduling test for restart/skip/history preservation; lead executed privileged local DB command,6/6 passed.
- [x] Record public source/license comparison and dated official latency/cost formulas. No competitor code is copied.
- [ ] Hand exact commit to A for independent cross-review and lead broad integration verification before push/PR.

Acceptance: request/body limits enforced before parsing; partial/error never removes listings; retry delay survives process restarts; success resets backoff; existing canonical IDs/V0 remain; pilot runtime cannot brand production mail evidence.
