# V0 WhatsApp notifications

WhatsApp extends the existing notification flow. No new housing model, monitor, history
stream, database or server is introduced. Existing Email subscriptions remain compatible.

## Boundaries

Committed HistoryEvent → `notifyHistory` → `NotificationService` → EmailChannel and
WhatsAppChannel → existing localhost relay → per-target SubscriptionDispatcher →
Resend or `TwilioWhatsAppProvider`.

Both channels receive the same HistoryEvent ID. The existing history coverage, freshness,
availability and dedup guards still apply. Email and WhatsApp use separate dispatch queues
and receipts; a WhatsApp outage does not invalidate an Email receipt or HistoryEvent.
Only notification wiring changed in background.js; providers, monitor parsing, history
reduction, V0 entities and readV0 are unchanged.

The sender/provider interface is `sendVerification({number,code})`,
`sendAvailability(event, subscription)` and `sendTest(event, subscription)` returning
`{accepted:true,id}`. Twilio-specific HTTP, authentication and template encoding stay in
`scripts/whatsapp-provider.mjs`. It uses the Node built-in fetch API; no SDK is required.

## Start and configure locally

1. Keep the existing Email values in the root `.env`; do not paste credentials into chat.
2. Add the following locally, using `.env.example` as a list of names:

   ```dotenv
   TWILIO_ACCOUNT_SID=AC...your account SID...
   TWILIO_AUTH_TOKEN=...your private token...
   TWILIO_WHATSAPP_FROM=whatsapp:+...your registered sender...
   TWILIO_WHATSAPP_CONTENT_SID=HX...approved housing template...
   TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID=HX...approved authentication template...
   ```

   `EMAIL_EXTENSION_ID` and `HOUSING_STREAM_ID` keep their existing values; do not
   generate a new history stream for this feature. Values above are examples, not valid
   credentials. Configuration status indicates presence/format only, not a successful
   provider login or template approval.
3. Stop the old `./dev --all` process with Ctrl+C, then run `./dev --all` (or
   `npm run dev:all`) from the repository root. The same 8765 website and 8767 relay
   are used. The dev command reuses already-running servers, so stop the old relay
   before restarting after a code or environment change.
4. Reload the installed extension from `outputs/Amsterdam-Housing-Watch/`.
   The existing Email-channel setting is preserved; WhatsApp forwards eligible
   HistoryEvents by default unless `settings.whatsappEnabled` is explicitly false.
   Recipient/channel opt-in is always checked by the relay.
5. Open `http://127.0.0.1:8765/dashboard.html#alerts`.

Missing WhatsApp configuration disables its controls and sending; Email still works.
Only the backend reads credentials. Target/configuration responses contain booleans,
never secrets. Do not expose this local relay directly to the Internet.

## Required Twilio browser setup (manual)

- Sign into [Twilio Console](https://console.twilio.com/). Create/activate an account
  if needed; billing, login and account confirmations remain manual.
- For an initial Sandbox experiment, open **Messaging → Try it out → Send a WhatsApp
  message** and follow the displayed **join**/QR instructions on your own phone.
  Joining a Sandbox alone is not sufficient for this application's two custom templates.
- For this complete template-based flow, register/enable your WhatsApp sender under
  **Messaging → Senders → WhatsApp Senders**, completing Meta/Twilio approval if needed.
- Open **Messaging → Content Template Builder**. Create and submit the housing alert
  template below and an authentication template with a six-digit code in variable `1`
  (Copy Code button). Copy each approved **HX Content SID** to your local `.env`.
- Copy the account SID and Auth Token from your own Console into `.env`, and enter
  your approved `whatsapp:+...` sender. No agent needs to see these values.

Templates and sender access depend on the account and Meta approval. Sandbox has limited
pre-approved templates; this implementation does not misuse an unrelated Sandbox template
or silently switch to unrestricted free-form messages. Approval and real delivery remain
unproven until tested on the configured account.

References: [Twilio templates](https://www.twilio.com/docs/whatsapp/tutorial/send-whatsapp-notification-messages-templates),
[authentication templates](https://www.twilio.com/docs/content/whatsappauthentication),
[WhatsApp quickstart](https://www.twilio.com/docs/whatsapp/quickstart).

## Template variables

Use a housing template whose approved body contains these variables in this order.
The relay sends `ContentSid` and `ContentVariables`, never a fallback free-form Body.

```text
Amsterdam Housing Intelligence: {{1}}
Building: {{2}}
Room type: {{3}}
Observation: {{4}}
Monthly rent: {{5}}
Eligibility: {{6}}
Official property page: {{7}}
Official application page: {{8}}
Detection time (UTC): {{9}}
You requested alerts for this building. Check the official website before applying;
this message does not guarantee availability, eligibility or a reservation.
Manage or disable your alerts in the Housing Intelligence website Alerts section.
```

Submit realistic sample values to Twilio/Meta for review; approval is not guaranteed.
Unknown rent/room type stays "Not yet verified". Only rent already marked verified in
the existing notification event is forwarded. URL validation uses the canonical provider
registry. Official URLs, provider names and identifiers are not translated.

## Subscription identity and phone proof

Email verification remains the existing passwordless management identity, including for
WhatsApp-only delivery. Verify email once, then use the WhatsApp controls in the same
Alerts section. No second product-facing subscription site is required.

Enter an E.164 number with an explicit + country code, check the opt-in, request a code,
and verify the six-digit code received on that phone. Formatting spaces/parentheses/hyphens
are removed; local numbers without country codes are rejected. A number cannot be attached
to two verified email identities. V0 does not implement a phone ownership-transfer flow.

Codes expire after ten minutes, allow at most five guesses, and are stored only as salted
hashes. Requests are limited to one/minute and five/hour per email or number. Codes are
never returned in HTTP responses or logs. Email/session authorization is required before
requesting a code. A newly verified number disables old-number WhatsApp settings instead
of silently transferring opt-in.

Then select Email, WhatsApp or both and apply to targets/subscriptions. Existing rows have
**Apply selected channels**; pause/unsubscribe remain the original controls. Recheck consent
when enabling WhatsApp. Settings changes preserve `subscribed_at`. Resubscribing creates a
new queue position and requires selecting WhatsApp again.

Optional additive subscription fields:

| Field | Meaning / legacy default |
| --- | --- |
| email_enabled | Email channel switch; absent means true |
| whatsapp_enabled | WhatsApp channel switch; absent means false |
| whatsapp_number | Verified normalized E.164 number; absent means unknown |
| whatsapp_verified_at | Phone possession proof timestamp |
| whatsapp_opted_in_at | Explicit consent timestamp from the verified phone challenge |

These fields belong to subscriptions, not the Housing Data Contract. Existing record IDs,
timestamps, sessions, history and Email receipt filenames are preserved. Store version 1
gets optional `phone_challenges`, `whatsapp_verifications` and `deliveries` collections.
`work/email-delivery/` stays ignored and private. One relay process owns the local file.

## Delivery records and failure behavior

For each event + subscription + channel, an atomic durable reservation is created before
calling a provider. Records contain `channel`, `subscription_id`, `history_event_id`,
`event_id`, `kind`, `status`, `attempted_at`, `provider_message_id`, and `failure_reason`.

- PENDING: dispatch reserved; a crash may leave the outcome uncertain.
- SENT: provider API accepted the message; **not** proof of delivery/read.
- FAILED: rejected or uncertain request; sanitized HTTP/error code or generic reason.

Email's original batch and transport dedup keys remain valid across upgrade. New WhatsApp
batches have their own keys and FIFO queues. Duplicate events/observations cannot resend
either channel. No automatic retry is performed: an uncertain network outcome can already
have sent a WhatsApp message, and Twilio Messages creation is not assumed idempotent.
Inspect the private ledger and provider Console before a deliberate recovery. Delivery
webhooks/read receipts and incoming STOP synchronization are not implemented in this local
V0; use the website pause/unsubscribe controls and provider controls. Those are prerequisites
to reassess before a public production rollout, not claims of production readiness.

## Safe own-number test

After configuration and phone verification, enable WhatsApp on your own subscription and
click **Send TEST WhatsApp (once/day)** on that row. This invokes authenticated
`POST /whatsapp/test` with the subscription ID; the backend derives the recipient and exact
official property links. It cannot send to an arbitrary browser-supplied recipient.

The template marker is **TEST / DEVELOPMENT** and observation explicitly says no real
availability was detected. It creates no housing HistoryEvent, Listing, or observation.
The delivery record has `kind:TEST` and `history_event_id:null`; durable dedup limits it to
one attempt per subscription/UTC day. A successful API receipt is not inbox proof: manually
confirm receipt on your own phone before claiming the channel works end-to-end.

No real send is required by automated tests. Tests intercept the external HTTP boundary;
store, verification, matching, FIFO, history and dispatcher code remain real.
