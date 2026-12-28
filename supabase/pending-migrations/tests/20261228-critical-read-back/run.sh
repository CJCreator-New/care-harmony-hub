#!/usr/bin/env bash
# Applies 20261228_critical_read_back.sql twice to a throwaway PostgreSQL and checks it.
#   bash supabase/pending-migrations/tests/20261228-critical-read-back/run.sh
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
sql -d app -f "$pending/20261228_critical_read_back.sql" -f "$pending/20261228_critical_read_back.sql"
echo "critical read-back: $(sql -d app -At -f "$here/assertions.sql")"
