# Housing platform audit and repair — 2026-09-23

## Findings and retained boundaries

The runtime is the existing Chrome MV3 extension in `outputs/Amsterdam-Housing-Watch`. Content adapters parse dedicated official tabs; a serialized background scheduler validates senders, applies retry/backoff and emits transitions. Local history partitions retain normalized listings, versions and availability episodes. GIS consumes static GeoJSON plus those observations. The localhost preview has no access to extension storage or scheduler.

Actual regressions: the options entry opened GIS, the dashboard advertised old OD/OC scope and retained application-data collection, missing provider state could look healthy, capabilities were duplicated in the GIS UI, and direct plan booking URLs were dropped by normalization. No existing scheduler, adapters, historical partitions or map library needed replacement.

## Changes

- `providers/registry.js` is the product capability registry. It consumes adapter identities/URLs, feeds `config.js`, homepage, GIS provider filters and monitoring status. Static dataset flags remain export metadata; live UI resolves support through the registry. Five targets across three providers are scheduled. Brinktoren remains visible as source-unavailable, not scheduled. OC remains deprecated/archived with its original identifiers and adapter. Xior's two schedulable targets are explicitly experimental: positive availability needs live validation.
- `monitoring/status.js` derives real state from enabled flag, each configured target, recent samples, tab identity, errors and unknown plans. Missing records cannot imply RUNNING. Browser previews explicitly show DISCONNECTED.
- Dashboard restores monitoring as the default entry. It shows recent confirmed entries, last check/success, official actions and notification configuration. The old application form, login-helper injection and background automatic login/open jobs are retired. Existing profile storage is untouched; an explicit user-confirmed delete control remains.
- `gis/facts.js` adds optional fact statuses/provenance at the read boundary without changing persisted history. Missing rent ranges, units, deposit and eligibility remain unknown. VERIFIED requires supporting source and date; old dated facts become STALE after 90 days (a UI freshness policy, not a claim the fact changed). Completeness separates known fields from verified ones. Exact property/availability/eligibility links remain available, generic root URLs are labelled general sources. Property details prioritize housing information; system details are collapsed.
- `i18n/` centralizes English, Simplified Chinese and Dutch, English fallback, local preference persistence and translation keys. Provider names, addresses, IDs and URLs remain canonical. Existing raw stored logs and provider diagnostics are preserved in their original language. Authored eligibility summaries have translated display equivalents; original dataset values are unchanged.
- `notifications/service.js` provides normalized availability events, matching rules, isolated channel results and Email/WhatsApp interfaces. Existing browser notification transport is retained. Unverified rent is omitted from outbound availability messages. Unknown eligibility directs users to official criteria. Exact official booking links survive normalization. No rental is claimed secured.
- `skills/housing-platform-maintainer/SKILL.md`, referenced by root `AGENTS.md`, contains durable maintenance rules only.

## Email / WhatsApp configuration boundary

No external delivery account, transport, recipient consent configuration or credentials exists in this repository. Both channels correctly return `not-configured`. Their injected transport contract is `send(event) -> {accepted:true,id?}`; acceptance is not delivery. Tests use fake transports only; no email or WhatsApp message was sent.

Real deployment needs a trusted server-side delivery gateway with authentication, recipient opt-in/verification, provider credentials, retries/idempotency and delivery receipts. Do not place SMTP passwords or WhatsApp API tokens in the extension. Bind a configured gateway transport to the existing channel interface only after those requirements are supplied. No paid service was provisioned and no unrequested channel was implemented.

## Verification and limits

Targeted tests cover registry/archival boundaries, missing/stale monitoring state, event matching and channel failure isolation, unknown/stale facts, translation completeness/persistence, retired forms, exact official notification navigation, history compatibility and GIS. Existing parser/engine tests run against fixtures and mocked Chrome APIs, not a continuously installed Chrome session. Browser preview checks cover English/Chinese/Dutch, reload persistence, GIS markers, details and official links.

The Chrome extension must be reloaded from its existing installation path to use these changes. This audit does not claim a live end-to-end vacancy alert on an occupied account. Anti-bot challenges still require the user's manual handling. Unknown building data remains unknown; this pass does not invent new source evidence or fetch speculative rental prices. Existing history is local and retains its 2 MB per-partition capacity limit.

Final regression run: 52 Node tests, 10 Python GIS tests, 13 parser fixtures and the legacy background/profile/login compatibility checks passed. Syntax/import/manifest checks and generated GeoJSON consistency passed. Log: `work/maintenance-audit/regression.log`. Browser inspection confirmed three languages, persisted preference, disabled preview controls and retained GIS layout.
