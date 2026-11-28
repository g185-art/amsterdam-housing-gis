> V2 update: see [Cloud email API and dispatcher V2](email-cloud-api.md) for the required database runtime binding, HTTPS subscription portal/API, target-scoped dispatcher locks and short transaction boundary. The V2 implementation supersedes the global send/preference-lock description below. Production sending remains disabled and source qualification unchanged.

# PostgreSQL email MVP (disabled by default)

This is an additive notification path, separate from collection and frozen V0. No live source is newly qualified. `QUALIFIED_CLOUD_TARGETS` remains empty, so production availability mail cannot currently be enqueued or sent. Offline tests inject transport functions and use a disposable database; passing them is not evidence of provider/inbox delivery.

## Runtime paths

- `node cloud/email-relay.js`: PostgreSQL subscriptions using the existing loopback website/relay UI, proof, ownership, canonical targets and unsubscribe operations. Set `EMAIL_SUBSCRIPTIONS_ENABLED=true` to start it; `EMAIL_VERIFICATION_ENABLED=true` separately permits verification requests. This MVP stays on `127.0.0.1:8767`, not an internet-facing authentication service. The existing website remains on `127.0.0.1:8765`.
- `node cloud/email-worker.js`: separate notification dispatcher. `EMAIL_SEND_ENABLED=true` explicitly enables processing. Unset/false returns before opening the DB or creating a transport. Positive integer `EMAIL_DAILY_LIMIT` and `EMAIL_MONTHLY_LIMIT` are mandatory for either enabled path; defaults permit no paid sending. Configure secrets only through the approved runtime secret mechanism: `DATABASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM`; the relay retains the existing `EMAIL_EXTENSION_ID` validation. Do not put credentials in static builds or chat.
- Legacy `scripts/email-relay.mjs` remains useful for local fixtures/target metadata, but real `/email` availability JSON and `EMAIL_TEST_FALLBACK` cannot bypass the committed PostgreSQL path. Standalone real verification also requires a persistent budget callback; use the PostgreSQL entrypoint. Fixture-injected tests remain supported.

Starting either enabled entrypoint applies additive `002_email.sql` through the existing migration lock. Production migration and activation are outside this implementation's authorization. There is no automatic import of old local subscriber files. Review consent, retention and source qualification before an approved migration. Never copy real subscriber data into test fixtures.

## Transaction and trust boundary

`saveRun` commits history events, private source evidence and eligible outbox records in one PostgreSQL transaction. Event/subscription uniqueness and an event batch latch freeze the eligible subscriber set; later subscribers or re-enabled subscriptions are not added on replay. Each row stores an immutable formatted-event payload and stable SHA256 provider idempotency key. Housing facts continue to come from the canonical registry/adapter; no public V0 schema or event identity changes.

Only a default, unmodified transport collector has production provenance. Supplying a custom fetcher/launcher, wrapping/replacing its check function, or passing JSON `verified`/`synthetic` flags does not grant it. Scheduled execution forwards request limits to the original collector rather than replacing its identity. Production source qualification is a reviewed code list, not a browser field or environment override. Tests cannot supply a qualification override to the built-in real provider transport.

Both enqueue and dispatch rejoin committed event, run, current monitor and current listing evidence. Healthy positive, canonical-source, enabled, fresh (at most three minutes), unambiguous available evidence is required. A newer check supersedes the pending event, even when healthy: the MVP conservatively skips the old job rather than applying a newer observation to its proof. UNKNOWN, stale, parser/network errors, partial results and unqualified/injected runs cannot authorize real transport. This may miss a notification if collection supersedes an event before dispatch; it avoids sending an old event based on a different observation.

## Dispatch and costs

A database session advisory lock serializes this MVP worker across processes and stays held during provider I/O. A durable lease/token fences completion; an expired lease may recover after a crash, using the original key and immutable payload. The provider timeout is 12 seconds. Retry only explicit 429/5xx outcomes; at most three attempts and no attempt after the event's three-minute horizon. Unknown transport outcomes are `uncertain`, not automatically replayed. Exact-once provider delivery or inbox order is not guaranteed; provider idempotency remains necessary during crash recovery.

Initial attempts follow persisted event/batch and subscriber time/ID order; a delayed retry does not block other due jobs. This guarantees dispatch attempt order only. Immediately before each attempt, the worker checks verified/enabled/non-unsubscribed preferences and source evidence again. A preference row lock covers this final check and provider request: an unsubscribe already committed wins; an unsubscribe racing an in-flight attempt waits and affects subsequent attempts.

Verification and availability share atomic UTC daily/monthly budget reservations. Reservations commit before provider I/O, including uncertain and failed attempts, and are not refunded automatically. A crash may consume a reservation without sending. No quota reset occurs on verification, resubscription or restart. `budget_exhausted`, `skipped`, `failed`, `uncertain`, `retry` and provider `accepted` remain distinct; acceptance does not mean delivered. Empty local recipient sets propagate `skipped/no_recipients`, including replay.

## Privacy and operating limits

The PostgreSQL preference row is private and contains normalized emails, hashed challenge/session tokens and scoped subscription preferences. The public V0 queries never read email tables. Verification links remain short-lived URL fragments; logs include only operation/status/opaque row IDs, not addresses, tokens, DSNs or provider bodies. Sessions/challenges are pruned and unsubscribed email tombstones lose the email after 30 days within 30 days plus the one-hour maintenance interval. Both PostgreSQL entrypoints run maintenance at startup and hourly without restart, clearing the timer on shutdown; terminal outbox data older than 30 days and old aggregate budgets are also pruned. Receipts/outbox state contain only opaque subscription references and provider receipts plus public event payloads.

Single-row subscription serialization and one active dispatcher intentionally limit throughput; verification/preference writes may wait up to the provider timeout during an attempt. This is a low-volume MVP, not multi-tenant internet ingress. Review indexed subscriber tables, per-origin/IP abuse controls, provider signature handling, monitoring and owner-approved retention before public access. No new billing/service was provisioned. Cost caps are counts of attempted messages; choose limits from approved provider pricing/budget rather than treating these counts as currency.

## Offline validation

`node --test tests/email-limits.test.mjs tests/email-worker.test.mjs tests/email-subscriptions.test.mjs tests/email-integration.test.mjs`

`node tests/email-outbox-postgres.mjs` initializes a fresh temporary PostgreSQL instance and injected mail/source fixtures only; it never reads `.env` or connects to a supplied production URL. `scripts/prepare-test-postgres.mjs` restores pinned native test-package symlinks after an `--ignore-scripts` install; it is test setup, not a production database migration or package download. The host must permit local shared memory and a loopback test port (default 55448). CI uses the same standalone entrypoint.
