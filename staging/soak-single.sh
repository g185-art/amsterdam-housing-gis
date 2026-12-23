#!/bin/sh
set -eu
test "${AHI_FIXTURE_SOAK_ENABLED:-}" = true
root=/var/lib/ahi-fixture
mountpoint -q "$root"
bin=$(pg_config --bindir)
data="$root/pgdata"
install -d -m 0700 -o postgres -g postgres "$data"
if [ ! -f "$data/PG_VERSION" ]; then
  runuser -u postgres -- "$bin/initdb" -D "$data" --auth-local=peer --auth-host=trust --no-instructions
fi
runuser -u postgres -- "$bin/pg_ctl" -D "$data" -o "-h 127.0.0.1 -p 55432 -k /tmp" -w start
cleanup() {
  if [ -n "${app_pid:-}" ]; then kill -TERM "$app_pid" 2>/dev/null || true; wait "$app_pid" || true; fi
  runuser -u postgres -- "$bin/pg_ctl" -D "$data" -m fast -w stop
}
trap cleanup EXIT
trap 'exit 0' INT TERM
if ! runuser -u postgres -- "$bin/psql" -h /tmp -p 55432 -Atqc "SELECT 1 FROM pg_database WHERE datname='ahi_fixture_soak'" | grep -qx 1; then
  runuser -u postgres -- "$bin/createdb" -h /tmp -p 55432 ahi_fixture_soak
fi
export SYNTHETIC_DATABASE_URL=postgresql://postgres@127.0.0.1:55432/ahi_fixture_soak
runuser -u node -- node staging/soak.mjs &
app_pid=$!
wait "$app_pid"
