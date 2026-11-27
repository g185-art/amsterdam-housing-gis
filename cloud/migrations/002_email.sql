-- Additive, private notification state. Never included in the public V0 projection.
CREATE TABLE IF NOT EXISTS email_subscription_state (
 id integer PRIMARY KEY CHECK(id=1), data jsonb NOT NULL
);
INSERT INTO email_subscription_state VALUES(1,'{"version":1,"subscriptions":[],"challenges":[],"sessions":[],"batches":{},"verificationRequests":[]}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS email_event_evidence (
 event_id text PRIMARY KEY REFERENCES availability_events(id), run_id uuid NOT NULL REFERENCES monitor_runs(id),
 provenance text NOT NULL CHECK(provenance IN ('production','unverified')),
 source_url text NOT NULL
);
CREATE TABLE IF NOT EXISTS email_outbox (
 id bigserial PRIMARY KEY, event_id text NOT NULL REFERENCES email_event_evidence(event_id),
 subscription_id text NOT NULL, target_id text NOT NULL REFERENCES monitor_state(target_id),
 subscribed_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, idempotency_key text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','retry','accepted','skipped','failed','uncertain','budget_exhausted')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0), next_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz, lease_token text, receipt_id text, last_code text,
 UNIQUE(event_id,subscription_id)
);
CREATE INDEX IF NOT EXISTS email_outbox_due ON email_outbox(status,next_attempt_at,id);
CREATE TABLE IF NOT EXISTS email_budgets (
 period text NOT NULL CHECK(period IN ('day','month')), bucket text NOT NULL,
 used integer NOT NULL DEFAULT 0 CHECK(used>=0), PRIMARY KEY(period,bucket)
);
CREATE TABLE IF NOT EXISTS email_event_batches (
 event_id text PRIMARY KEY REFERENCES email_event_evidence(event_id), created_at timestamptz NOT NULL DEFAULT now(),
 recipient_count integer NOT NULL CHECK(recipient_count>=0)
);
-- Old pending rows without snapshots cannot be sent; enqueue supplies immutable payloads.
ALTER TABLE email_outbox ADD COLUMN IF NOT EXISTS payload jsonb;
CREATE TABLE IF NOT EXISTS email_latest_runs (
 target_id text PRIMARY KEY REFERENCES monitor_state(target_id), run_id uuid NOT NULL REFERENCES monitor_runs(id)
);
