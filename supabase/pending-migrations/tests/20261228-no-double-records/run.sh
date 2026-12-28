#!/usr/bin/env bash
# Applies 20261228_no_double_records.sql twice to a throwaway PostgreSQL and checks it.
#   bash supabase/pending-migrations/tests/20261228-no-double-records/run.sh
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
sql -d postgres -c "CREATE DATABASE app"
sql -d app -f "$pending/../../scripts/db/supabase-compat-shim.sql" -f "$here/fixture.sql"
sql -d app -f "$pending/20261228_no_double_records.sql" -f "$pending/20261228_no_double_records.sql"

# Two people at the same moment: the first has saved but not finished when the second one starts.
race() {
  sql -d app -c "BEGIN; $1; SELECT pg_sleep(2); COMMIT;" >/dev/null & first=$!
  sleep 0.7
  if sql -d app -c "${3:-$1}" 2>"$work/second"; then echo "$2: both were saved" >&2; exit 1; fi
  grep -q "a moment ago" "$work/second" || { cat "$work/second" >&2; exit 1; }
  wait "$first"
}
race "INSERT INTO medication_administrations (prescription_item_id, status) VALUES ('00000000-0000-4000-8000-0000000000b1', 'given')" "dose"
race "INSERT INTO appointments (doctor_id, scheduled_time) VALUES ('00000000-0000-4000-8000-0000000000d5', '11:00')" "appointment"
# The same, with the second one on the next day.
visit="INSERT INTO appointments (doctor_id, scheduled_date, scheduled_time, duration_minutes) VALUES ('00000000-0000-4000-8000-0000000000d6',"
race "$visit '2027-01-05', '23:30', 60)" "appointment over midnight" "$visit '2027-01-06', '00:15', 30)"

echo "no double records: $(sql -d app -At -f "$here/assertions.sql" | tail -1)"
