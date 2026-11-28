# Cloud email API and dispatcher V2

This code is deployment preparation and offline-tested implementation, not an activated service. Real sends remain off unless separately enabled, and the production source qualification list remains empty. No provider, production database, certificate, secret or paid resource is created by these changes.

## Database-owned runtime identity

Migration003 adds a singleton database identity and a nullable runtime ID on private email evidence. A dedicated database is explicitly bound once to either `production` or `private-pilot` with a UUID chosen by its owner. The provisioning API refuses rebinding an existing database to a different mode or UUID. Collector/API/dispatcher startups never create this binding automatically. The old nullable event evidence remains ineligible.

After deployment/migration has separately been approved, the provisioning entrypoint is `node cloud/runtime-provenance.js bind` with `EMAIL_BIND_DATABASE=true`, `DATABASE_URL`, `EMAIL_RUNTIME_ID` and `EMAIL_RUNTIME_MODE`. This operation writes to the selected database; do not run it against production as part of local tests. A pilot and production must use distinct actual databases with distinct identities. Different URL strings or credentials pointing to the same database are not separation: runtime identity checks catch that mistake. The application assumes database administrators are trusted; use restricted service roles and separately scoped migration credentials in deployment.

The monitor transaction stamps a production event only when its collector is the unmodified real collector AND the actual database is bound to production. Source qualification, canonical URLs and fresh positive healthy evidence remain independently required. A caller's JSON `verified`/`synthetic`/`production` flag is never evidence. The dispatcher rechecks the stamped identity against the actual database before every attempt. Scheduled pilot/production collection also checks the actual database mode before source I/O; a private-pilot URL accidentally pointing at production is rejected before calling the collector. A private-pilot worker returns disabled before connecting or creating a real mail transport; API verification in pilot mode is rejected before starting.

## HTTPS subscription API

`node cloud/email-api.js` is the new independent entrypoint, disabled unless `EMAIL_API_ENABLED=true`.

Required configuration when explicitly starting it:

- `DATABASE_URL`, `EMAIL_RUNTIME_ID`, `EMAIL_RUNTIME_MODE`: must match the owner-bound actual database.
- `EMAIL_PUBLIC_ORIGIN`: one exact HTTPS origin, including any nondefault port, with no path, query, credentials or trailing slash.
- `EMAIL_ALLOWED_ORIGINS`: an explicit comma-separated list of exact HTTPS origins including the public origin. Wildcards, reflected origins and opaque/null origins are rejected.
- `EMAIL_TLS_CERT_FILE`, `EMAIL_TLS_KEY_FILE`: direct Node TLS inputs supplied only by the deployment owner. The API does not trust `X-Forwarded-Proto`, forwarded hosts or arbitrary proxy assertions. A TLS reverse proxy would need a separately reviewed integration rather than downgrading this check.
- `EMAIL_API_RATE_SECRET`: at least32 characters, used to key stored client address fingerprints. Never place it in a browser artifact. Request caps are30/minute per client and600/minute globally, shared persistently across replicas/restarts. Stored buckets contain keyed fingerprints and expire after an hour through normal maintenance.
- `EMAIL_API_PORT` defaults8443 and `EMAIL_API_BIND_HOST` defaults127.0.0.1. Changing the bind interface does not enable mail.

Verification additionally requires `EMAIL_VERIFICATION_ENABLED=true`, production mode, provider configuration `RESEND_API_KEY`/`EMAIL_FROM`, and explicit positive `EMAIL_DAILY_LIMIT`/`EMAIL_MONTHLY_LIMIT`. Verification and availability attempts share the existing atomic persistent budgets. The cumulative verification cooldown/hourly ledger survives link exchange and restarts. Failures/unknown outcomes never refund a mail reservation automatically.

The API serves a minimal reused subscription portal at `/subscriptions` and its script at `/subscriptions.js`. Verification links always use the configured HTTPS origin and `/subscriptions#verify=...`, never request Host/returnURL input. The token stays in a URL fragment and the portal clears it before exchanging it for a tab-scoped session. No password, rental credential or application document is collected.

All API operations use exact POST paths and JSON; bearer sessions are required except for target metadata, link requests and one-time link exchange. Host must equal the configured HTTPS authority, the socket must actually be TLS, and Origin must exactly match the allowed list. No credentials are reflected in CORS; sessions are bearer tokens rather than cookies. Responses are no-store and no-referrer. Preference responses omit emails and internal verification fields. Only the session owner's subscriptions can be read/changed/unsubscribed. `/subscriptions/status` returns aggregate delivery outcomes for that owner only. There is no availability ingestion endpoint or public subscriber list. Invalid proofs and unauthorized IDs receive generic errors without provider response bodies or personal details.

Direct HTTPS request/response bounds are16KiB JSON,10s headers,15s request timeout and100 requests per connection. This is an MVP application limit, not a substitute for platform network/DDoS controls. Client-address rate limits use the actual TLS socket address and do not trust spoofable forwarded headers; a future reverse proxy must preserve meaningful peer identity under an explicitly authenticated design.

## Dispatcher changes

V2 keeps immutable payloads/stable provider keys, finite attempt/freshness windows, durable leases/fencing and conservative outcome states. Claim/reservation and final authorization are short transactions; external provider I/O does not hold the singleton preference row lock. An unsubscribe committed before the final attempt check wins. A change after that check races an already-started attempt and applies to subsequent attempts. No system can revoke a request already sent to a mail provider.

The claim query considers one oldest due head per target, so an arbitrarily long queue behind one busy target cannot hide another target. Target-scoped session locks prevent live senders from overtaking one another for one target while allowing independent targets to dispatch concurrently. Shared daily/monthly budgets still reserve atomically across targets. A crashed connection can release its lock while the external outcome is uncertain: the finite retry horizon and stable provider idempotency key remain necessary. Do not claim exact-once inbox delivery or global inbox ordering.

## Offline evidence

Run `node --test tests/email-cloud-api.test.mjs tests/email-runtime.test.mjs tests/email-worker.test.mjs` for in-process TLS-handler/configuration fixtures with no listener or external requests. `node tests/email-outbox-postgres.mjs` creates a disposable PostgreSQL and injected transports only. It checks real transaction/identity/rate/budget/lease semantics and that a provider callback can lock preferences immediately, proving no database transaction spans mail I/O. Production activation, trusted source qualification, TLS hosting and real mail acceptance remain separate approvals and acceptance tests.
