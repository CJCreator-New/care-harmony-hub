#!/usr/bin/env bash
# Applies 20261228_discharge.sql twice to a throwaway PostgreSQL and checks it, from both shapes the
# table has had: what is live (drizzle 0019 and 0021) and what supabase/migrations builds.
#   bash supabase/pending-migrations/tests/20261228-discharge/run.sh
# Needs PostgreSQL 16 in PG_BIN. As root, the server runs as "nobody".
set -euo pipefail
PG_BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../../.." && pwd)
work=$(mktemp -d)
as=()
if [ "$(id -u)" = 0 ]; then chown nobody "$work"; chmod 755 "$work"; as=(setpriv --reuid=nobody --regid=nogroup --clear-groups env HOME="$work"); fi
stop() { "${as[@]}" "$PG_BIN/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"; }
trap stop EXIT
"${as[@]}" "$PG_BIN/initdb" -D "$work/data" -U postgres -A trust >/dev/null
"${as[@]}" "$PG_BIN/pg_ctl" -D "$work/data" -o "-k $work -c listen_addresses='' -c wal_level=logical" -l "$work/log" -w start >/dev/null
sql() { "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$work" -U postgres "$@"; }

old_row="('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000033'"
for shape in live repository; do
  sql -d postgres -c "CREATE DATABASE $shape"
  sql -d "$shape" -f "$root/scripts/db/supabase-compat-shim.sql" 2>&1 | grep -v NOTICE || true
  sql -d "$shape" -f "$here/fixture.sql"
  if [ "$shape" = live ]; then
    sql -d live -f "$root"/drizzle/migrations/0019_*.sql -f "$root"/drizzle/migrations/0021_*.sql 2>&1 | grep -v NOTICE || true
    sql -d live -c "INSERT INTO discharge_workflows (hospital_id, patient_id, initiated_by, admission_id, status, current_step)
      VALUES $old_row, '00000000-0000-0000-0000-000000000011', gen_random_uuid(), 'med_reconciled', 4)"
  else
    sql -d repository -f "$root/supabase/migrations/20260311000003_patient_discharge_workflow.sql" -f "$root/supabase/migrations/20260909000004_discharge_workflow_row_locking.sql" 2>&1 | grep -v NOTICE || true
    # Section 2 of 20261113000001, the discharge part.
    sed -n '/^-- 2. ADR-0014/,/^-- 2b. ADR-0013/p' "$root/supabase/migrations/20261113000001_adr_0012_0015_flow_optimization.sql" | sql -d repository 2>&1 | grep -v NOTICE || true
    sql -d repository -c "INSERT INTO discharge_workflows (hospital_id, patient_id, initiated_by, status, current_step, doctor_signed, pharmacy_cleared)
      VALUES $old_row, '00000000-0000-0000-0000-000000000021', 'staging', 'pharmacist', true, true)"
  fi
  # A patient with two open discharges stops the file, and nothing of it stays.
  columns="SELECT count(*) FROM information_schema.columns WHERE table_name = 'discharge_workflows'"
  before=$(sql -d "$shape" -At -c "$columns")
  admission=$([ "$shape" = live ] && echo 'admission_id, ' || true)
  copy=$(sql -d "$shape" -At -c "INSERT INTO discharge_workflows (hospital_id, patient_id, initiated_by, ${admission}status, current_step)
    SELECT hospital_id, patient_id, initiated_by, ${admission}status, current_step FROM discharge_workflows LIMIT 1 RETURNING id")
  if sql -d "$shape" -f "$root/supabase/pending-migrations/20261228_discharge.sql" >"$work/twice" 2>&1; then echo "$shape: applied with two open discharges"; exit 1; fi
  grep -q 'two open discharges: 00000000-0000-0000-0000-000000000033' "$work/twice" || { cat "$work/twice"; exit 1; }
  [ "$(sql -d "$shape" -At -c "$columns")" = "$before" ] || { echo "$shape: a part of the file stayed"; exit 1; }
  # What the hint says works on the old table.
  sql -d "$shape" -c "UPDATE discharge_workflows SET status = 'cancelled' WHERE id = '$copy'"
  sql -d "$shape" -f "$root/supabase/pending-migrations/20261228_discharge.sql" 2>&1 | grep -v NOTICE || true
  sql -d "$shape" -f "$root/supabase/pending-migrations/20261228_discharge.sql" 2>&1 | grep -v NOTICE || true
  sql -d "$shape" -c "DELETE FROM discharge_workflows WHERE id = '$copy'"
  # The old words are still there after the second run.
  want=$([ "$shape" = live ] && echo 'med_reconciled|4' || echo 'staging|pharmacist')
  got=$(sql -d "$shape" -At -c "SELECT metadata #>> '{before_20261228,status}', metadata #>> '{before_20261228,current_step}' FROM discharge_workflows")
  [ "$got" = "$want" ] || { echo "$shape: old words are \"$got\", expected \"$want\""; exit 1; }
  echo "$shape:"; sql -d "$shape" -At -f "$here/assertions.sql"
done
