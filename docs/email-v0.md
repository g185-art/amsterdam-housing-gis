> Phase 3 safety update: this document describes the historical local V0 contract. Real availability delivery through the legacy localhost JSON ingestion and fixed-recipient fallback is now blocked. For current PostgreSQL subscriptions, shared persistent budgets and the committed-event outbox, see [Email outbox MVP](email-outbox.md). Runtime sending is disabled by default and no cloud target is newly qualified. Fixture-injected offline tests remain supported.

# V0 local Email subscriptions

HistoryEvent → existing EmailChannel → local relay → verified subscribers → Email API.
`readV0()` and monitoring/history storage are unchanged. The outgoing notification adds
`monitor_id` from the existing target identity so the relay does not infer it from names.

## Run and configure

Node 22+. Put secrets in ignored root `.env` (never in chat or the extension):

```
RESEND_API_KEY=<sending API key>
EMAIL_FROM=<verified sender address>
EMAIL_EXTENSION_ID=<installed Chrome extension ID>
HOUSING_STREAM_ID=<unique stable identifier for this installation/history stream>
```

Run `node --env-file=.env scripts/email-relay.mjs` from the project root, then open
the existing website at http://127.0.0.1:8765/dashboard.html#alerts on the same computer (start the frontend with `npm run dev`). Keep relay and Chrome running.

1. In Alerts → Email Alerts, enter your email and select building targets.
2. Subscribe to request a 15-minute, single-use verification link. Selected target IDs are stored in the backend challenge; they do not occupy a queue position yet.
3. Open the link: it returns to the main website, exchanges for a seven-day management session and creates subscriptions atomically. Manage targets, enable/disable or unsubscribe in the same Alerts section. Priority starts when verified subscriptions are created.
4. If the session expires or a different browser is used, request another email link.

Verification tokens are hashed in storage and carried in the URL fragment, removed by
page code before exchange. Session tokens are hashed on the relay and held in the tab's
sessionStorage. A link or session authorizes only that email's subscriptions. No password
or account is created. Ending the session in the UI clears that tab's token.

Enable the existing extension Email channel if not already enabled. Reload the unpacked
extension after updating its files. In its service-worker developer console:

```js
const {housingWatchV1:s}=await chrome.storage.local.get('housingWatchV1');
s.settings.emailEnabled=true;
await chrome.storage.local.set({housingWatchV1:s});
```

No provider credentials go into this command. Fixed `EMAIL_TO` is ignored by default.
Only for local single-recipient testing, explicitly set `EMAIL_TEST_FALLBACK=true` and
`EMAIL_TO=<test recipient>`; this bypasses subscriptions, so do not use it for V0 acceptance.

## Storage and ordering

`work/email-delivery/subscriptions.json` holds local private subscription data and batch
receipts, excluded from Git. Files use owner-only permissions and atomic replacement;
one relay process owns this store. This is local single-writer V0, not a multi-worker DB.
Preserve the directory across restart; do not delete receipts to retry delivery.

Required fields: subscription_id (UUID), email (trimmed/lowercase), monitor_id (canonical
active target ID), subscribed_at (UTC ISO timestamp), verified (boolean), enabled (boolean),
created_at and updated_at (UTC ISO timestamps). Optional unsubscribed_at is a tombstone.
Building IDs/names come from the existing canonical registry, never another target list.

Only verified email sessions can create subscriptions. Duplicate email+target returns
the same row, including when disabled. Enable/disable does not change subscribed_at.
Unsubscribe retains a disabled tombstone. Resubscribe creates a new ID and later timestamp;
per-target timestamps are monotonic even within one clock millisecond. Equal timestamps
in retained/imported records sort by subscription_id. Delivery selects verified, enabled,
non-unsubscribed rows sorted by subscribed_at ASC, then subscription_id ASC.

Each target dispatches sequentially. A persisted event batch snapshots eligible subscription
IDs before sending; replay does not add later subscribers. Enabled/unsubscribed state is
checked again before each dispatch. Per-subscription transport receipts use stream ID +
subscription ID + HistoryEvent ID. UNKNOWN, error, partial and stale upstream observations
remain excluded. The relay also rejects invalid/unknown/error/stale availability events.

Guarantee: dispatch attempt order, NOT inbox arrival order. API acceptance is not delivery.
Failure of one recipient does not stop subsequent attempts. Pending/uncertain batches are
not replayed automatically after a crash; this conservatively avoids duplicates but can
lose sends. There is no guaranteed-delivery outbox or automatic recovery in this V0.
A large batch can expire the three-minute freshness limit; expired recipients are skipped
with failed receipts instead of receiving old availability.

## Security and verification boundary

Subscription operations accept only the existing website Origin (`http://127.0.0.1:8765`), this relay's debug Origin or the configured extension Origin and require email proof
for all preference reads/writes. Availability ingestion accepts only the configured extension
Origin. Fixed localhost Host validation blocks alternate hosts. Do not expose this relay
on a public network: it is local V0, with a per-email verification cooldown and bounded
pending challenges, not a hardened public subscription service.

Mock tests cover subscription ownership, persistence, duplicates, verification expiry,
FIFO/ties, unsubscribe/resubscribe, correct target recipients, repeat events and unsafe
observations. On 2026-09-30 the user confirmed both verification and the isolated OD South East
housing alert were received in Gmail. This confirms this local test delivery, not future delivery guarantees. Do not fabricate production
history for the test. Complete acceptance with a real meaningful monitor event, correlate
its event ID and relay receipt, and confirm receipt manually.

The standalone `/subscriptions` page is optional internal debugging only. Users never need to visit it; verification emails always return to the main website. The dashboard loads this preference panel independently of monitor connectivity. Relay downtime displays an inline unavailable state with retry, without blocking other frontend areas. No readV0, monitor or history interfaces were changed.

### One-command local startup

Run `./dev --all` (or `npm run dev:all`) from the project root. It starts or verifies
existing services on 8765 and 8767, loads an optional ignored `.env`, and prints
http://127.0.0.1:8765/dashboard.html#alerts. Ctrl+C stops only children it started.
Without Email configuration the relay still serves target metadata; the UI displays
not configured and disables subscribing. Sending and verification remain blocked.
