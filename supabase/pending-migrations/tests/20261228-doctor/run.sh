#!/usr/bin/env bash
# Applies 20261228_doctor.sql twice to a throwaway PostgreSQL and checks it, without the state
# machine of 20261105000007 (as live) and with it.
#   bash supabase/pending-migrations/tests/20261228-doctor/run.sh
# Needs PostgreSQL 16 in PG_BIN. As root, the server runs as "nobody".
set -euo pipefail
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
here=$(cd "$(dirname "$0")" && pwd)
pending=$(cd "$here/../.." && pwd)
work=$(mktemp -d)
as=()
if [ "$(id -u)" = 0 ]; then chown nobody "$work"; chmod 755 "$work"; as=(setpriv --reuid=nobody --regid=nogroup --clear-groups env HOME="$work"); fi
stop() { "${as[@]}" "$PG_BIN/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"; }
trap stop EXIT
"${as[@]}" "$PG_BIN/initdb" -D "$work/data" -U postgres -A trust >/dev/null
"${as[@]}" "$PG_BIN/pg_ctl" -D "$work/data" -o "-k $work -c listen_addresses='' -c wal_level=logical" -l "$work/log" -w start >/dev/null
export PGOPTIONS='-c client_min_messages=warning'
sql() { "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$work" -U postgres "$@"; }

for shape in live state_machine; do
  sql -d postgres -c "CREATE DATABASE $shape"
  sql -d "$shape" -f "$pending/../../scripts/db/supabase-compat-shim.sql" -f "$here/fixture.sql"
  if [ "$shape" = state_machine ]; then sql -d "$shape" -f "$pending/20261105000007_state_machines.sql"; fi
  sql -d "$shape" -f "$pending/20261228_doctor.sql" -f "$pending/20261228_doctor.sql"
  echo "$shape: $(sql -d "$shape" -At -f "$here/assertions.sql")"
done
