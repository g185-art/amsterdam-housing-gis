CREATE TABLE IF NOT EXISTS buildings(id text PRIMARY KEY, provider text NOT NULL, data jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS room_types(id text PRIMARY KEY, building_id text NOT NULL REFERENCES buildings(id), provider_room_type_id text, data jsonb NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS room_type_native ON room_types(building_id,provider_room_type_id) WHERE provider_room_type_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS monitor_state(
 target_id text PRIMARY KEY, building_id text NOT NULL REFERENCES buildings(id), enabled boolean NOT NULL,
 status text NOT NULL DEFAULT 'unverified' CHECK(status IN ('healthy_no_availability','healthy_available','network_error','parser_error','unverified','disabled')),
 last_check_at timestamptz, last_successful_check_at timestamptz, next_check_at timestamptz,
 last_error text, room_types_found integer, listings_found integer, history jsonb NOT NULL,
 interval_ms integer NOT NULL CHECK(interval_ms>=60000));
CREATE TABLE IF NOT EXISTS monitor_runs(id uuid PRIMARY KEY, target_id text NOT NULL REFERENCES monitor_state(target_id), checked_at timestamptz NOT NULL, status text NOT NULL, diagnostics jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS runs_target_time ON monitor_runs(target_id,checked_at DESC);
CREATE TABLE IF NOT EXISTS listings(id text PRIMARY KEY, target_id text NOT NULL REFERENCES monitor_state(target_id), building_id text NOT NULL REFERENCES buildings(id), room_type_id text REFERENCES room_types(id), data jsonb NOT NULL, last_seen_at timestamptz NOT NULL, uncertain_since timestamptz);
CREATE INDEX IF NOT EXISTS listings_building ON listings(building_id);
CREATE TABLE IF NOT EXISTS availability_observations(run_id uuid NOT NULL REFERENCES monitor_runs(id), listing_id text NOT NULL REFERENCES listings(id), observed_at timestamptz NOT NULL, status text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(run_id,listing_id));
CREATE INDEX IF NOT EXISTS observations_listing_time ON availability_observations(listing_id,observed_at DESC);
CREATE TABLE IF NOT EXISTS availability_events(id text PRIMARY KEY, target_id text NOT NULL REFERENCES monitor_state(target_id), listing_id text NOT NULL REFERENCES listings(id), type text NOT NULL, observed_at timestamptz NOT NULL, data jsonb NOT NULL);
