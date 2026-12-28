-- Run by run.sh after 20261228_doctor.sql has been applied twice. Any failure raises.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.sign_in(p_who text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || p_who, 'role', 'authenticated')::text, false),
         set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || p_who, false),
         set_config('request.jwt.claim.role', 'authenticated', false) $$;
-- What a move ends in: the new status, or the name of the refusal.
CREATE FUNCTION pg_temp.move(p_from text, p_to text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_id uuid; v_status text;
BEGIN
  INSERT INTO public.prescriptions (hospital_id, status) VALUES ('00000000-0000-0000-0000-0000000000a1', p_from) RETURNING id INTO v_id;
  UPDATE public.prescriptions SET status = p_to WHERE id = v_id RETURNING status INTO v_status;
  RETURN v_status;
EXCEPTION WHEN OTHERS THEN RETURN split_part(SQLERRM, ':', 1);
END $$;
CREATE FUNCTION pg_temp.is(p_got text, p_want text, p_what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION '%: expected %, got %', p_what, p_want, p_got; END IF; END $$;

SET ROLE authenticated;
SELECT pg_temp.sign_in('23') \g /dev/null
DO $$ BEGIN PERFORM pg_temp.is((SELECT count(*)::text FROM public.drug_interactions), '0', 'a patient reads nothing'); END $$;
SELECT pg_temp.sign_in('21') \g /dev/null
DO $$ DECLARE v_changed int; BEGIN
  PERFORM pg_temp.is((SELECT string_agg(drug1_name, ',') FROM public.drug_interactions), 'Warfarin', 'a doctor reads the own list only');
  DELETE FROM public.drug_interactions;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  PERFORM pg_temp.is(v_changed::text, '0', 'a doctor deletes nothing');
  PERFORM pg_temp.is(pg_temp.move('pending_clarification', 'pending'), 'pending', 'doctor answers');
  PERFORM pg_temp.is(pg_temp.move('pending_clarification', 'cancelled'), 'cancelled', 'doctor withdraws');
  PERFORM pg_temp.is(pg_temp.move('pending', 'cancelled'), 'cancelled', 'doctor cancels an empty one');
END $$;

SELECT to_regprocedure('public.sm_check_prescription_status()') IS NOT NULL AS has_machine \gset
\if :has_machine
DO $$ BEGIN
  PERFORM pg_temp.is(pg_temp.move('pending', 'verified'), 'SM_ROLE_FORBIDDEN', 'doctor does not verify');
  PERFORM pg_temp.is(pg_temp.move('dispensed', 'pending'), 'SM_ILLEGAL_TRANSITION', 'nothing returns from dispensed');
  PERFORM pg_temp.is(pg_temp.move('verified', 'cancelled'), 'SM_ILLEGAL_TRANSITION', 'a verified one is not cancelled here');
END $$;
SELECT pg_temp.sign_in('22') \g /dev/null
DO $$ BEGIN
  PERFORM pg_temp.is(pg_temp.move('pending', 'verified'), 'verified', 'pharmacist verifies');
  PERFORM pg_temp.is(pg_temp.move('pending_clarification', 'pending'), 'SM_ROLE_FORBIDDEN', 'pharmacist does not answer the question');
END $$;
\endif
\echo ok
