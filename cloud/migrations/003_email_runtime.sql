-- An owner-provisioned identity binds one actual database to exactly one trust domain.
CREATE TABLE IF NOT EXISTS email_runtime_identity (
 id integer PRIMARY KEY CHECK(id=1),runtime_id uuid NOT NULL UNIQUE,
 mode text NOT NULL CHECK(mode IN ('production','private-pilot')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE email_event_evidence ADD COLUMN IF NOT EXISTS runtime_id uuid;
CREATE TABLE IF NOT EXISTS email_api_limits (
 bucket timestamptz NOT NULL,subject text NOT NULL,used integer NOT NULL CHECK(used>=0),PRIMARY KEY(bucket,subject)
);
