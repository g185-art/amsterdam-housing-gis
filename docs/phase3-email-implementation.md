# Phase 3 email implementation

Approved scope: Winston's Phase 3 request, 2026-11-27. Baseline after authorized PR #4 merge: `3def6723bc2106366dbe760a74ebedb5152fb8b2`.

Reuse the existing subscription proof/ownership and notification formatting. Add PostgreSQL persistence and an outbox rather than another provider, queue service, or source of housing facts. Preserve frozen V0, canonical IDs, and all conservative availability semantics. Runtime remains disabled by default; tests use disposable PostgreSQL and injected email transports only.

1. Core Engineering: failing regression tests first for cumulative rate limits and zero recipients; fix the existing local path. Add schema, persistent subscriptions/outbox, committed-event eligibility, transactional enqueue, stable keys, bounded attempts/backoff/lease recovery and persistent daily/monthly budgets. Preserve verification, unsubscribe, privacy and recheck eligibility immediately before dispatch. Add an explicit safe worker entry point. All tests must be offline; no production URLs, credentials or paid resources.
2. Review & QA: assess risks in parallel, then independently review the final diff and run meaningful tests. Send concise findings to the lead; do not edit implementation files or delegate.
3. Lead: authorize and verify PR #4 merge, document Ke handoff in issue #7, integrate required tests into the regression runner/CI, resolve findings through Core Engineering, independently verify and commit the reviewed result, push only the feature branch, open a Draft PR against the integration branch.

Acceptance: limits survive verification and restart; no-recipient is skipped, never provider-accepted; events/subscribers are snapshotted durably and uniquely; retries have explicit count/time ceilings and stable provider idempotency; concurrent/crashed workers do not duplicate dispatch; failed/uncertain outcomes remain observable; budgets are consumed atomically and persist across restart; unsubscribe is checked before every attempt; unverified/stale/partial/unknown/synthetic evidence never reaches a real transport; no P0/P1 review finding remains unresolved. Real provider exactly-once/inbox arrival must not be claimed.

Implementation decisions are delegated within these constraints. No additional planning approval is requested: the user explicitly authorized implementation and autonomous routine choices. Any shared boundary additions are documented here and in the Draft PR; existing V0 and provider interfaces remain compatible. Source qualification, production activation, real emails and production migration remain outside authorization.

## Completed validation and review

Ke's PR #5 correction was handed off in [issue #7](https://github.com/g185-art/amsterdam-housing-gis/issues/7), assigned to RainyKyx. PR #5 was not merged or included in this implementation.

Core Engineering implemented the email path; independent Review & QA identified and rechecked immutable retry payloads, latest-run provenance (including same-timestamp synthetic rechecks), durable verification budgets and periodic privacy cleanup. All four findings were addressed. Lead's final offline regression passed 152 Node tests, five role-configuration tests, ten GIS tests, parser and legacy fixtures. Disposable PostgreSQL suites passed 18 email checks and nine monitoring/persistence checks, with real email calls zero and live provider smoke explicitly disabled. CI now includes the five role configuration tests and disposable email PostgreSQL suite. Local success is separate from the new PR's hosted CI and production acceptance.

Remaining P2 activation gate: default collector identity does not itself encode the scheduled run mode. Before qualifying sources or enabling real delivery, record trusted production-run context in notification provenance, or verify that pilot database roles cannot be used by the email worker. Keep the separate pilot database requirement. Current empty source qualification and disabled sending remain fail-closed; this branch does not claim general pilot isolation solely from collector branding.

The MVP serializes preference state and dispatch, skips events superseded by any later check, and leaves uncertain outcomes for review. Lease-row recovery is tested; killing a process during a real provider response, inbox delivery and provider idempotency guarantees were not tested. Existing local subscriber files are not automatically imported. Production migration/activation, any real sends, source permissions, isolation and budget values require separate approval.
