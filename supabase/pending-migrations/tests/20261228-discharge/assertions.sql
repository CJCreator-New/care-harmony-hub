-- Run by run.sh after 20261228_discharge.sql has been applied twice. Any failure raises.
\set ON_ERROR_STOP on

CREATE FUNCTION pg_temp.fails(p_sql text, p_expect text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%' || p_expect || '%' THEN RAISE EXCEPTION 'expected "%", got "%"', p_expect, SQLERRM; END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'expected "%", but it was accepted: %', p_expect, p_sql;
END $$;

CREATE FUNCTION pg_temp.approve(p_wf uuid, p_step text, p_who text, p_clearance text, p_meta jsonb DEFAULT '{}') RETURNS text LANGUAGE sql AS $$
  SELECT r.current_step || '/' || r.status FROM public.approve_discharge_step(
    p_wf, '00000000-0000-0000-0000-0000000000a1', p_step,
    ('00000000-0000-0000-0000-0000000000' || p_who)::uuid, p_clearance, p_meta) r $$;
CREATE FUNCTION pg_temp.move(p_wf uuid, p_from text, p_to text, p_status text, p_who text, p_reason text) RETURNS text LANGUAGE sql AS $$
  SELECT r.current_step || '/' || r.status FROM public.transition_discharge_workflow(
    p_wf, '00000000-0000-0000-0000-0000000000a1', p_from, p_to, p_status,
    ('00000000-0000-0000-0000-0000000000' || p_who)::uuid, p_reason, '{}') r $$;
CREATE FUNCTION pg_temp.is(p_got text, p_want text, p_what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION '%: expected %, got %', p_what, p_want, p_got; END IF; END $$;

-- The row that was there before the migration kept its place in the new words.
DO $$ BEGIN
  PERFORM pg_temp.is((SELECT current_step || '/' || status || '/' || doctor_signed || pharmacy_cleared || billing_cleared
                        FROM public.discharge_workflows WHERE patient_id = '00000000-0000-0000-0000-000000000033'),
                     'billing/staging/truetruefalse', 'old row');
END $$;

-- What the edge function sends to start a discharge. No admission is needed.
INSERT INTO public.discharge_workflows (id, hospital_id, patient_id, initiated_by, current_step, status, doctor_signed, last_action_by)
VALUES ('00000000-0000-0000-0000-000000000041', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000031',
        '00000000-0000-0000-0000-000000000011', 'pharmacist', 'staging', true, '00000000-0000-0000-0000-000000000011');

DO $$
DECLARE w uuid := '00000000-0000-0000-0000-000000000041';
BEGIN
  PERFORM pg_temp.fails(format('INSERT INTO public.discharge_workflows (hospital_id, patient_id, initiated_by, last_action_by, doctor_signed)
    SELECT hospital_id, patient_id, initiated_by, last_action_by, true FROM public.discharge_workflows WHERE id = %L', w), 'one_open_per_patient');

  -- Roles.
  PERFORM pg_temp.fails('INSERT INTO public.discharge_workflows (hospital_id, patient_id, initiated_by, last_action_by, doctor_signed)
    VALUES (''00000000-0000-0000-0000-0000000000a1'', ''00000000-0000-0000-0000-000000000032'', ''00000000-0000-0000-0000-000000000014'', ''00000000-0000-0000-0000-000000000014'', true)', 'ROLE_FORBIDDEN');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''pharmacist'', ''14'', ''pharmacy'')', w), 'ROLE_FORBIDDEN');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''pharmacist'', ''18'', ''pharmacy'')', w), 'ROLE_FORBIDDEN');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''nurse'', ''14'', ''nurse'')', w), 'STEP_MISMATCH');

  -- Pharmacy clears; billing then clears the row that used to be parked on pharmacy.
  PERFORM pg_temp.is(pg_temp.approve(w, 'pharmacist', '12', 'pharmacy', '{"medicines": []}'), 'billing/staging', 'pharmacy first');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''billing'', ''12'', ''pharmacy'')', w), 'ALREADY_CLEARED');

  -- Money. A cancelled invoice is not owed; a part-paid one is.
  INSERT INTO public.invoices (hospital_id, patient_id, total, paid_amount, status) VALUES
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000031', 1500, 300, 'partial'),
    ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000031', 9000, 0, 'cancelled');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''billing'', ''13'', ''billing'')', w), 'BALANCE_DUE: 1200.00');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''billing'', ''13'', ''billing'', ''{"reason":"ok"}'')', w), 'BALANCE_DUE');
  PERFORM pg_temp.is(pg_temp.approve(w, 'pharmacist', '13', 'billing', '{"reason": "Insurer pays on Friday"}'), 'nurse/in_progress', 'billing with a reason');
  PERFORM pg_temp.is((SELECT financial_details ->> 'balance_due' FROM public.discharge_workflows WHERE id = w), '1200', 'amount on record');

  -- The nurse finds the patient unwell: everything has to be done again.
  PERFORM pg_temp.fails(format('SELECT pg_temp.move(%L, ''nurse'', ''doctor'', ''in_progress'', ''12'', ''Chest pain'')', w), 'ROLE_FORBIDDEN');
  PERFORM pg_temp.fails(format('SELECT pg_temp.move(%L, ''nurse'', ''doctor'', ''in_progress'', ''14'', ''no'')', w), 'REASON_REQUIRED');
  PERFORM pg_temp.is(pg_temp.move(w, 'nurse', 'doctor', 'in_progress', '14', 'BP 85/50 on standing'), 'doctor/in_progress', 'nurse sends back');
  PERFORM pg_temp.is((SELECT (doctor_signed OR pharmacy_cleared OR billing_cleared)::text FROM public.discharge_workflows WHERE id = w), 'false', 'clearances reset');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''doctor'', ''12'', ''pharmacy'')', w), 'STEP_MISMATCH');

  -- The doctor signs again (this used to answer 400), billing goes first, then pharmacy.
  PERFORM pg_temp.is(pg_temp.approve(w, 'doctor', '11', 'doctor', '{"reason": "Fluids given, BP 118/76"}'), 'pharmacist/staging', 'doctor signs again');
  UPDATE public.invoices SET paid_amount = total WHERE status = 'partial';
  PERFORM pg_temp.is(pg_temp.approve(w, 'pharmacist', '13', 'billing'), 'pharmacist/staging', 'billing first, nothing due');
  PERFORM pg_temp.is(pg_temp.approve(w, 'pharmacist', '12', 'pharmacy'), 'nurse/in_progress', 'pharmacy second');

  -- The gate holds even for a direct write by the service role.
  PERFORM pg_temp.fails(format('UPDATE public.discharge_workflows SET billing_cleared = false WHERE id = %L', w), 'discharge_nurse_release_gate');
  PERFORM pg_temp.fails(format('SELECT pg_temp.approve(%L, ''nurse'', ''16'', ''nurse'')', w), 'ROLE_FORBIDDEN');
  PERFORM pg_temp.is(pg_temp.approve(w, 'nurse', '14', 'nurse'), 'completed/completed', 'nurse releases');
  PERFORM pg_temp.fails(format('SELECT pg_temp.move(%L, ''completed'', ''cancelled'', ''cancelled'', ''11'', ''Too late'')', w), 'TERMINAL_STATE');

  -- Who did what, on the discharge and in the log.
  PERFORM pg_temp.is((SELECT string_agg(h ->> 'action', ',' ORDER BY n) FROM public.discharge_workflows,
                        jsonb_array_elements(metadata -> 'history') WITH ORDINALITY AS t(h, n) WHERE id = w),
    'started,pharmacy_cleared,billing_cleared,sent_back,signed_again,billing_cleared,pharmacy_cleared,released', 'history');
  PERFORM pg_temp.is((SELECT metadata -> 'history' -> 3 ->> 'reason' FROM public.discharge_workflows WHERE id = w), 'BP 85/50 on standing', 'reason in history');
  PERFORM pg_temp.is((SELECT metadata -> 'history' -> 3 ->> 'by' FROM public.discharge_workflows WHERE id = w), 'Nisha Nurse', 'name in history');
  PERFORM pg_temp.is((SELECT count(*)::text FROM public.activity_logs WHERE entity_id = w), '8', 'activity_logs');
END $$;

-- Sent back to pharmacy, cancelled, and against advice.
INSERT INTO public.discharge_workflows (id, hospital_id, patient_id, initiated_by, current_step, status, doctor_signed, last_action_by)
VALUES ('00000000-0000-0000-0000-000000000042', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000032',
        '00000000-0000-0000-0000-000000000011', 'pharmacist', 'staging', true, '00000000-0000-0000-0000-000000000011');
DO $$
DECLARE w uuid := '00000000-0000-0000-0000-000000000042';
BEGIN
  PERFORM pg_temp.fails(format('SELECT pg_temp.move(%L, ''pharmacist'', ''pharmacist'', ''staging'', ''13'', ''Not covered'')', w), 'ILLEGAL_TRANSITION');
  PERFORM pg_temp.approve(w, 'pharmacist', '12', 'pharmacy');
  PERFORM pg_temp.is(pg_temp.move(w, 'billing', 'pharmacist', 'staging', '13', 'Brand not covered'), 'pharmacist/staging', 'billing to pharmacy');
  PERFORM pg_temp.fails(format('SELECT pg_temp.move(%L, ''pharmacist'', ''cancelled'', ''cancelled'', ''17'', ''Staying longer'')', w), 'ROLE_FORBIDDEN');
  PERFORM pg_temp.is(pg_temp.move(w, 'pharmacist', 'cancelled', 'cancelled', '11', 'Staying longer'), 'cancelled/cancelled', 'cancel');
  PERFORM pg_temp.is((SELECT cancellation_reason FROM public.discharge_workflows WHERE id = w), 'Staying longer', 'cancel reason');
  INSERT INTO public.discharge_workflows (hospital_id, patient_id, initiated_by, current_step, status, doctor_signed, last_action_by, metadata)
  VALUES ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000011',
          'completed_ama', 'completed_ama', true, '00000000-0000-0000-0000-000000000011', '{"last_reason": "Wants to go home", "history": [{"action": "forged"}]}');
  PERFORM pg_temp.is((SELECT metadata -> 'history' -> 0 ->> 'action' || ':' || (metadata -> 'history' -> 0 ->> 'reason') FROM public.discharge_workflows WHERE status = 'completed_ama'),
                     'left_against_advice:Wants to go home', 'against advice');
END $$;

-- Reads and writes of signed-in people.
CREATE FUNCTION pg_temp.seen_by(p_user text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || p_user, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.discharge_workflows;
  RESET ROLE;
  RETURN n;
END $$;
DO $$ BEGIN
  PERFORM pg_temp.is(pg_temp.seen_by('24')::text, '4', 'nurse reads');
  PERFORM pg_temp.is(pg_temp.seen_by('26')::text, '0', 'deactivated nurse');
  PERFORM pg_temp.is(pg_temp.seen_by('25')::text, '0', 'lab technician');
  PERFORM pg_temp.is(pg_temp.seen_by('28')::text, '0', 'other hospital');
END $$;
DO $$ BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000022', true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.discharge_workflows SET rejection_reason = 'x'; RAISE EXCEPTION 'client could write';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.approve_discharge_step(gen_random_uuid(), gen_random_uuid(), 'x', gen_random_uuid(), 'pharmacy', '{}'); RAISE EXCEPTION 'client could approve';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.transition_discharge_workflow(gen_random_uuid(), gen_random_uuid(), 'x', 'y', 'z', gen_random_uuid(), 'x', '{}'); RAISE EXCEPTION 'client could move';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
END $$;

SELECT 'all discharge checks passed' AS result;
