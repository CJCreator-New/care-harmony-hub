-- =============================================================================
-- PENDING MIGRATION (not in supabase/migrations/, so nothing applies it by itself).
--
-- 20261228_discharge.sql
-- Makes the discharge of ADR-0014 work: the doctor signs, then pharmacy and billing clear in
-- either order, then the nurse releases.
--
-- Why it is needed. The live table (drizzle 0019, 0021) cannot hold a discharge at all:
--   * admission_id is NOT NULL, and there is no admissions table to take one from;
--   * current_step is an INTEGER, but transition_discharge_workflow writes a word into it;
--   * the status CHECK refuses 'staging', and the clearance columns do not exist;
--   * the read policy compares profiles.id with auth.uid(), so no one sees a row;
--   * transition_discharge_workflow is executable by any signed-in user, for any hospital;
--   * approve_discharge_step does not exist.
-- supabase/migrations/20261113000001 (section 2) was meant to do part of this. It fails on the
-- live table, because it compares the integer step with words. This file does not need it, and
-- also works on a database where it was applied.
--
-- What it does
--   1. Columns: current_step as text, admission_id optional, the ADR-0014 flags.
--   2. Existing rows are moved to the same words. No row is deleted, and the old words stay in
--      metadata.before_20261228.
--   3. CHECKs, including the release gate. One open discharge per patient.
--   4. approve_discharge_step and transition_discharge_workflow: the only way to move a
--      discharge. They lock the row, check the role of the actor, and are callable by the
--      service role only (the discharge-workflow edge function). Billing cannot clear a patient
--      who still owes money without a written reason; the amount is read here, not sent in.
--   5. A trigger writes who did what to metadata.history and to activity_logs, in the same
--      transaction, so a step cannot be taken without its record.
--   6. Reads: active staff of the hospital in the five roles that work on discharges. No client
--      writes.
--
-- Run it AFTER 20261105000007_state_machines.sql if that file is ever promoted: its discharge
-- trigger knows only the old one-after-the-other order and is removed here. Never run that file
-- after this one.
--
-- Safe to run twice. Checked by tests/20261228-discharge/ from both starting points.
-- =============================================================================

BEGIN;

DO $guard$
BEGIN
  IF to_regclass('public.discharge_workflows') IS NULL OR to_regclass('public.activity_logs') IS NULL
     OR to_regprocedure('public.is_active_staff_of(uuid, text[])') IS NULL THEN
    RAISE EXCEPTION '20261228_discharge: needs discharge_workflows, activity_logs and is_active_staff_of(uuid, text[])';
  END IF;
END
$guard$;

-- 1. Columns ------------------------------------------------------------------

DROP TRIGGER IF EXISTS discharge_workflows_audit_status_change ON public.discharge_workflows;
DROP TRIGGER IF EXISTS sm_discharge_workflow_transition ON public.discharge_workflows;
DROP TRIGGER IF EXISTS discharge_workflows_record ON public.discharge_workflows;

DO $checks$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.discharge_workflows'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ~ '(status|current_step)' LOOP
    EXECUTE format('ALTER TABLE public.discharge_workflows DROP CONSTRAINT %I', c.conname);
  END LOOP;
END
$checks$;

ALTER TABLE public.discharge_workflows
  ADD COLUMN IF NOT EXISTS admission_id uuid,
  ADD COLUMN IF NOT EXISTS doctor_signed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pharmacy_cleared boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS billing_cleared boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS staging_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_action_by uuid,
  ADD COLUMN IF NOT EXISTS last_action_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS clinical_notes jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS medication_reconciliation jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS financial_details jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS checkout_details jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS doctor_clearance_by uuid,
  ADD COLUMN IF NOT EXISTS doctor_clearance_at timestamptz,
  ADD COLUMN IF NOT EXISTS pharmacist_reconciliation_by uuid,
  ADD COLUMN IF NOT EXISTS pharmacist_reconciliation_at timestamptz,
  ADD COLUMN IF NOT EXISTS billing_clearance_by uuid,
  ADD COLUMN IF NOT EXISTS billing_clearance_at timestamptz,
  ADD COLUMN IF NOT EXISTS nurse_confirmed_by uuid,
  ADD COLUMN IF NOT EXISTS nurse_confirmed_at timestamptz;

ALTER TABLE public.discharge_workflows ALTER COLUMN admission_id DROP NOT NULL;

-- People are recorded by profiles.id. A database built from supabase/migrations points two
-- columns at profiles.user_id instead.
DO $people$
DECLARE c record;
BEGIN
  FOR c IN SELECT con.conname, att.attname
             FROM pg_constraint con
             JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
             JOIN pg_attribute ref ON ref.attrelid = con.confrelid AND ref.attnum = con.confkey[1]
            WHERE con.conrelid = 'public.discharge_workflows'::regclass AND con.contype = 'f'
              AND con.confrelid = 'public.profiles'::regclass AND ref.attname = 'user_id' LOOP
    EXECUTE format('ALTER TABLE public.discharge_workflows DROP CONSTRAINT %I', c.conname);
    EXECUTE format('UPDATE public.discharge_workflows d SET %1$I = p.id FROM public.profiles p WHERE p.user_id = d.%1$I', c.attname);
    EXECUTE format('ALTER TABLE public.discharge_workflows ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.profiles(id)', c.conname, c.attname);
  END LOOP;
END
$people$;

ALTER TABLE public.discharge_workflows ALTER COLUMN current_step DROP DEFAULT;
ALTER TABLE public.discharge_workflows ALTER COLUMN current_step TYPE text USING current_step::text;

-- 2. Existing rows ------------------------------------------------------------

-- What each old row said is kept on it, so that the conversion can be checked or undone. A row
-- made after this file has a history (section 5) and is left alone.
UPDATE public.discharge_workflows
   SET metadata = COALESCE(metadata, '{}'::jsonb)
       || jsonb_build_object('before_20261228', jsonb_build_object('status', status, 'current_step', current_step))
 WHERE NOT COALESCE(metadata, '{}'::jsonb) ?| ARRAY['before_20261228', 'history'];

-- Words of drizzle 0019.
UPDATE public.discharge_workflows d
   SET status = m.new_status, current_step = m.step,
       doctor_signed = m.signed, pharmacy_cleared = m.pharmacy, billing_cleared = m.billing
  FROM (VALUES
    ('pending_review',    'in_progress', 'doctor',     false, false, false),
    ('clinical_cleared',  'staging',     'pharmacist', true,  false, false),
    ('nurse_confirmed',   'staging',     'pharmacist', true,  false, false),
    ('med_reconciled',    'staging',     'billing',    true,  true,  false),
    ('financial_cleared', 'in_progress', 'nurse',      true,  true,  true),
    ('discharged',        'completed',   'completed',  true,  true,  true),
    ('finalized',         'completed',   'completed',  true,  true,  true)
  ) AS m(old_status, new_status, step, signed, pharmacy, billing)
 WHERE d.status = m.old_status;

UPDATE public.discharge_workflows SET current_step = 'cancelled'
 WHERE status = 'cancelled' AND current_step <> 'cancelled';

-- Words of the one-after-the-other pipeline (ADR-0003). A row at billing had passed pharmacy; a
-- row at the nurse had passed both.
UPDATE public.discharge_workflows
   SET doctor_signed = current_step <> 'doctor',
       pharmacy_cleared = current_step NOT IN ('doctor', 'pharmacist'),
       billing_cleared = current_step NOT IN ('doctor', 'pharmacist', 'billing'),
       status = CASE WHEN current_step IN ('pharmacist', 'billing') THEN 'staging'
                     WHEN current_step = 'completed' THEN 'completed' ELSE 'in_progress' END
 WHERE status IN ('draft', 'in_progress')
    OR (status = 'completed' AND NOT (doctor_signed AND pharmacy_cleared AND billing_cleared));

-- During staging the row stands at whoever still has to clear, pharmacy first.
UPDATE public.discharge_workflows
   SET current_step = CASE WHEN pharmacy_cleared THEN 'billing' ELSE 'pharmacist' END
 WHERE status = 'staging';

ALTER TABLE public.discharge_workflows ALTER COLUMN current_step SET DEFAULT 'pharmacist';
ALTER TABLE public.discharge_workflows ALTER COLUMN status SET DEFAULT 'staging';

-- 3. What a row may say ---------------------------------------------------------

ALTER TABLE public.discharge_workflows
  ADD CONSTRAINT discharge_workflows_status_check
    CHECK (status IN ('in_progress', 'staging', 'completed', 'completed_ama', 'cancelled')),
  ADD CONSTRAINT discharge_workflows_current_step_check
    CHECK (current_step IN ('doctor', 'pharmacist', 'billing', 'nurse', 'completed', 'completed_ama', 'cancelled')),
  -- No patient reaches the nurse's release, or leaves, without all three.
  ADD CONSTRAINT discharge_nurse_release_gate
    CHECK (current_step NOT IN ('nurse', 'completed') OR (doctor_signed AND pharmacy_cleared AND billing_cleared));

DO $one_open$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS discharge_workflows_one_open_per_patient
    ON public.discharge_workflows (patient_id)
    WHERE status IN ('in_progress', 'staging');
EXCEPTION WHEN unique_violation THEN
  -- Nothing of this file is kept: without the index, a patient could go on having two.
  RAISE EXCEPTION '20261228_discharge: not applied, because a patient has two open discharges: %',
    (SELECT string_agg(twice.patient_id::text, ', ')
       FROM (SELECT patient_id FROM public.discharge_workflows
              WHERE status IN ('in_progress', 'staging')
              GROUP BY patient_id HAVING count(*) > 1) AS twice)
    USING HINT = 'Set the status of the one that is not in use to ''cancelled'', then run this file again.';
END
$one_open$;

-- 5. Who did what -----------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_discharge_history()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_before jsonb := '[]'::jsonb;
  v_from   text;
  v_action text;
  v_person record;
  v_reason text := NULLIF(btrim(NEW.metadata ->> 'last_reason'), '');
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_before := COALESCE(OLD.metadata -> 'history', '[]'::jsonb);
    v_from := OLD.current_step;
    IF OLD.status IN ('completed', 'completed_ama', 'cancelled')
       AND (NEW.status, NEW.current_step) IS DISTINCT FROM (OLD.status, OLD.current_step) THEN
      RAISE EXCEPTION 'TERMINAL_STATE: this discharge is %', OLD.status USING ERRCODE = '23514';
    END IF;
  END IF;

  v_action := CASE
    WHEN TG_OP = 'INSERT' AND NEW.status = 'completed_ama' THEN 'left_against_advice'
    WHEN TG_OP = 'INSERT' THEN 'started'
    WHEN NEW.status = OLD.status AND NEW.current_step = OLD.current_step
         AND NEW.pharmacy_cleared = OLD.pharmacy_cleared
         AND NEW.billing_cleared = OLD.billing_cleared THEN NULL
    WHEN NEW.status = 'completed_ama' THEN 'left_against_advice'
    WHEN NEW.status = 'cancelled' THEN 'cancelled'
    WHEN NEW.status = 'completed' THEN 'released'
    WHEN NEW.doctor_signed AND NOT OLD.doctor_signed THEN 'signed_again'
    WHEN NEW.pharmacy_cleared AND NOT OLD.pharmacy_cleared THEN 'pharmacy_cleared'
    WHEN NEW.billing_cleared AND NOT OLD.billing_cleared THEN 'billing_cleared'
    ELSE 'sent_back'
  END;

  IF v_action IS NULL THEN
    NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb) || jsonb_build_object('history', v_before);
    RETURN NEW;
  END IF;

  SELECT p.user_id, btrim(p.first_name || ' ' || p.last_name) AS name INTO v_person
    FROM public.profiles p WHERE p.id = NEW.last_action_by;
  IF v_person.user_id IS NULL THEN
    RAISE EXCEPTION 'ACTOR_REQUIRED: a discharge step needs the person who took it' USING ERRCODE = '23514';
  END IF;

  -- The moves below check their own roles; a new row has only this check.
  IF TG_OP = 'INSERT' AND NOT public.discharge_actor_has_role(NEW.last_action_by, NEW.hospital_id, ARRAY['doctor', 'admin']) THEN
    RAISE EXCEPTION 'ROLE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  NEW.metadata := (COALESCE(NEW.metadata, '{}'::jsonb) - 'last_reason') || jsonb_build_object(
    'history', v_before || jsonb_build_object(
      'at', now(), 'action', v_action, 'by', v_person.name,
      'from', v_from, 'to', NEW.current_step, 'reason', v_reason));

  INSERT INTO public.activity_logs (user_id, hospital_id, action_type, entity_type, entity_id, details)
  VALUES (v_person.user_id, NEW.hospital_id, 'discharge_' || v_action, 'discharge_workflow', NEW.id,
          jsonb_build_object('patient_id', NEW.patient_id, 'from_step', v_from,
                             'to_step', NEW.current_step, 'reason', v_reason));
  RETURN NEW;
END
$$;

CREATE TRIGGER discharge_workflows_record
  BEFORE INSERT OR UPDATE ON public.discharge_workflows
  FOR EACH ROW EXECUTE FUNCTION public.record_discharge_history();

-- 4. The two moves -----------------------------------------------------------------

-- True when this person is active in this hospital and holds one of these roles there.
CREATE OR REPLACE FUNCTION public.discharge_actor_has_role(_profile_id uuid, _hospital_id uuid, _roles text[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.user_id
     WHERE p.id = _profile_id AND p.hospital_id = _hospital_id AND COALESCE(p.is_active, true)
       AND (r.hospital_id = _hospital_id OR r.hospital_id IS NULL)
       AND r.role::text = ANY (_roles))
$$;

-- The result types differ between databases (jsonb or the row), so both are dropped first.
DROP FUNCTION IF EXISTS public.approve_discharge_step(uuid, uuid, text, uuid, text, jsonb);
DROP FUNCTION IF EXISTS public.transition_discharge_workflow(uuid, uuid, text, text, text, uuid, text, jsonb);

-- One discipline clears. p_clearance says which (doctor, pharmacy, billing, nurse). Pharmacy and
-- billing work at the same time, so for them the step the row stands at does not matter; for the
-- doctor and the nurse p_expected_step must still be where the row is.
CREATE FUNCTION public.approve_discharge_step(
  p_workflow_id uuid, p_hospital_id uuid, p_expected_step text, p_actor_id uuid,
  p_clearance text, p_metadata jsonb DEFAULT '{}'::jsonb)
RETURNS public.discharge_workflows
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  w public.discharge_workflows;
  v_details jsonb := COALESCE(p_metadata, '{}'::jsonb);
  v_reason text := NULLIF(btrim(COALESCE(p_metadata ->> 'reason', '')), '');
  v_roles text[];
  v_due numeric;
BEGIN
  SELECT * INTO w FROM public.discharge_workflows
   WHERE id = p_workflow_id AND hospital_id = p_hospital_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WORKFLOW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF w.status IN ('completed', 'completed_ama', 'cancelled') THEN
    RAISE EXCEPTION 'TERMINAL_STATE: this discharge is %', w.status USING ERRCODE = '23514';
  END IF;

  v_roles := CASE p_clearance WHEN 'doctor' THEN ARRAY['doctor'] WHEN 'pharmacy' THEN ARRAY['pharmacist']
                              WHEN 'billing' THEN ARRAY['receptionist', 'admin'] WHEN 'nurse' THEN ARRAY['nurse'] END;
  IF v_roles IS NULL THEN RAISE EXCEPTION 'INVALID_CLEARANCE: %', p_clearance USING ERRCODE = '23514'; END IF;
  IF NOT public.discharge_actor_has_role(p_actor_id, p_hospital_id, v_roles) THEN
    RAISE EXCEPTION 'ROLE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_clearance IN ('doctor', 'nurse') AND (w.current_step <> p_clearance OR p_expected_step <> p_clearance) THEN
    RAISE EXCEPTION 'STEP_MISMATCH: expected %, got %', p_clearance, w.current_step USING ERRCODE = '23514';
  END IF;
  IF p_clearance IN ('pharmacy', 'billing') THEN
    IF (p_clearance = 'pharmacy' AND w.pharmacy_cleared) OR (p_clearance = 'billing' AND w.billing_cleared) THEN
      RAISE EXCEPTION 'ALREADY_CLEARED: %', p_clearance USING ERRCODE = '23505';
    END IF;
    IF w.status <> 'staging' THEN
      RAISE EXCEPTION 'STEP_MISMATCH: the doctor has not signed' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF p_clearance = 'billing' THEN
    SELECT COALESCE(SUM(GREATEST(COALESCE(i.total, 0) - COALESCE(i.paid_amount, 0), 0)), 0) INTO v_due
      FROM public.invoices i
     WHERE i.patient_id = w.patient_id AND i.hospital_id = w.hospital_id AND i.status::text <> 'cancelled';
    IF v_due > 0 AND length(COALESCE(v_reason, '')) < 5 THEN
      RAISE EXCEPTION 'BALANCE_DUE: %', to_char(v_due, 'FM999999999990.00') USING ERRCODE = '23514';
    END IF;
    v_details := v_details || jsonb_build_object('balance_due', v_due);
  END IF;

  UPDATE public.discharge_workflows SET
    doctor_signed = true,
    pharmacy_cleared = CASE p_clearance WHEN 'pharmacy' THEN true ELSE w.pharmacy_cleared END,
    billing_cleared = CASE p_clearance WHEN 'billing' THEN true ELSE w.billing_cleared END,
    current_step = CASE
      WHEN p_clearance = 'nurse' THEN 'completed'
      WHEN p_clearance = 'pharmacy' THEN CASE WHEN w.billing_cleared THEN 'nurse' ELSE 'billing' END
      WHEN p_clearance = 'billing' THEN CASE WHEN w.pharmacy_cleared THEN 'nurse' ELSE 'pharmacist' END
      ELSE 'pharmacist' END,
    status = CASE
      WHEN p_clearance = 'nurse' THEN 'completed'
      WHEN p_clearance = 'pharmacy' AND w.billing_cleared THEN 'in_progress'
      WHEN p_clearance = 'billing' AND w.pharmacy_cleared THEN 'in_progress'
      ELSE 'staging' END,
    clinical_notes = CASE p_clearance WHEN 'doctor' THEN COALESCE(w.clinical_notes, '{}'::jsonb) || v_details ELSE w.clinical_notes END,
    medication_reconciliation = CASE p_clearance WHEN 'pharmacy' THEN v_details ELSE w.medication_reconciliation END,
    financial_details = CASE p_clearance WHEN 'billing' THEN v_details ELSE w.financial_details END,
    checkout_details = CASE p_clearance WHEN 'nurse' THEN v_details ELSE w.checkout_details END,
    doctor_clearance_by = CASE p_clearance WHEN 'doctor' THEN p_actor_id ELSE w.doctor_clearance_by END,
    doctor_clearance_at = CASE p_clearance WHEN 'doctor' THEN now() ELSE w.doctor_clearance_at END,
    pharmacist_reconciliation_by = CASE p_clearance WHEN 'pharmacy' THEN p_actor_id ELSE w.pharmacist_reconciliation_by END,
    pharmacist_reconciliation_at = CASE p_clearance WHEN 'pharmacy' THEN now() ELSE w.pharmacist_reconciliation_at END,
    billing_clearance_by = CASE p_clearance WHEN 'billing' THEN p_actor_id ELSE w.billing_clearance_by END,
    billing_clearance_at = CASE p_clearance WHEN 'billing' THEN now() ELSE w.billing_clearance_at END,
    nurse_confirmed_by = CASE p_clearance WHEN 'nurse' THEN p_actor_id ELSE w.nurse_confirmed_by END,
    nurse_confirmed_at = CASE p_clearance WHEN 'nurse' THEN now() ELSE w.nurse_confirmed_at END,
    staging_started_at = CASE p_clearance WHEN 'doctor' THEN now() ELSE w.staging_started_at END,
    rejection_reason = NULL,
    last_action_by = p_actor_id, last_action_at = now(), updated_at = now(),
    metadata = COALESCE(w.metadata, '{}'::jsonb) || jsonb_build_object('last_reason', v_reason)
  WHERE id = w.id
  RETURNING * INTO w;
  RETURN w;
END
$$;

-- Everything that is not a clearance: sending back (to the doctor, pharmacy or billing),
-- cancelling, and leaving against medical advice. Sending back clears what has to be done again.
CREATE FUNCTION public.transition_discharge_workflow(
  p_workflow_id uuid, p_hospital_id uuid, p_expected_step text, p_next_step text, p_next_status text,
  p_actor_id uuid, p_rejection_reason text DEFAULT NULL, p_metadata jsonb DEFAULT '{}'::jsonb)
RETURNS public.discharge_workflows
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  w public.discharge_workflows;
  v_reason text := NULLIF(btrim(COALESCE(p_rejection_reason, '')), '');
  v_status text;
  v_allowed boolean;
BEGIN
  SELECT * INTO w FROM public.discharge_workflows
   WHERE id = p_workflow_id AND hospital_id = p_hospital_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'WORKFLOW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF w.status IN ('completed', 'completed_ama', 'cancelled') THEN
    RAISE EXCEPTION 'TERMINAL_STATE: this discharge is %', w.status USING ERRCODE = '23514';
  END IF;
  IF w.current_step <> p_expected_step THEN
    RAISE EXCEPTION 'STEP_MISMATCH: expected %, got %', p_expected_step, w.current_step USING ERRCODE = '23514';
  END IF;
  IF length(COALESCE(v_reason, '')) < 5 THEN
    RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE = '23514';
  END IF;

  v_status := CASE p_next_step WHEN 'doctor' THEN 'in_progress' WHEN 'pharmacist' THEN 'staging'
    WHEN 'billing' THEN 'staging' WHEN 'cancelled' THEN 'cancelled' WHEN 'completed_ama' THEN 'completed_ama' END;
  IF v_status IS NULL OR p_next_status IS DISTINCT FROM v_status
     OR (p_next_step = 'doctor' AND w.current_step = 'doctor')
     OR (p_next_step = 'pharmacist' AND NOT w.pharmacy_cleared)
     OR (p_next_step = 'billing' AND NOT w.billing_cleared) THEN
    RAISE EXCEPTION 'ILLEGAL_TRANSITION: % to %', w.current_step, p_next_step USING ERRCODE = '23514';
  END IF;

  v_allowed := CASE
    WHEN p_next_step = 'completed_ama' THEN
      public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['doctor', 'admin'])
    WHEN p_next_step = 'cancelled' THEN
      public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['admin'])
      OR (w.initiated_by = p_actor_id AND public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['doctor']))
    WHEN w.current_step = 'nurse' THEN
      public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['nurse'])
    WHEN p_next_step = 'doctor' THEN
      public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['pharmacist', 'receptionist', 'admin'])
    ELSE -- billing hands back to pharmacy
      public.discharge_actor_has_role(p_actor_id, p_hospital_id, ARRAY['receptionist', 'admin']) END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'ROLE_FORBIDDEN' USING ERRCODE = '42501'; END IF;

  UPDATE public.discharge_workflows SET
    current_step = p_next_step,
    status = v_status,
    doctor_signed = w.doctor_signed AND p_next_step <> 'doctor',
    pharmacy_cleared = w.pharmacy_cleared AND p_next_step NOT IN ('doctor', 'pharmacist'),
    billing_cleared = w.billing_cleared AND p_next_step NOT IN ('doctor', 'billing'),
    rejection_reason = CASE WHEN p_next_step IN ('doctor', 'pharmacist', 'billing') THEN v_reason END,
    cancellation_reason = CASE WHEN p_next_step = 'cancelled' THEN v_reason ELSE w.cancellation_reason END,
    checkout_details = CASE WHEN p_next_step = 'completed_ama' THEN COALESCE(p_metadata, '{}'::jsonb) ELSE w.checkout_details END,
    last_action_by = p_actor_id, last_action_at = now(), updated_at = now(),
    metadata = COALESCE(w.metadata, '{}'::jsonb) || jsonb_build_object('last_reason', v_reason)
  WHERE id = w.id
  RETURNING * INTO w;
  RETURN w;
END
$$;

REVOKE ALL ON FUNCTION public.record_discharge_history() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.discharge_actor_has_role(uuid, uuid, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approve_discharge_step(uuid, uuid, text, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transition_discharge_workflow(uuid, uuid, text, text, text, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_discharge_step(uuid, uuid, text, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_discharge_workflow(uuid, uuid, text, text, text, uuid, text, jsonb) TO service_role;

-- 6. Who reads ---------------------------------------------------------------------

ALTER TABLE public.discharge_workflows ENABLE ROW LEVEL SECURITY;

DO $policies$
DECLARE p record;
BEGIN
  -- Restrictive policies only narrow access, so they stay.
  FOR p IN SELECT policyname FROM pg_policies
            WHERE schemaname = 'public' AND tablename = 'discharge_workflows' AND permissive = 'PERMISSIVE' LOOP
    EXECUTE format('DROP POLICY %I ON public.discharge_workflows', p.policyname);
  END LOOP;
END
$policies$;

CREATE POLICY discharge_workflows_staff_read ON public.discharge_workflows
  FOR SELECT TO authenticated
  USING (public.is_active_staff_of(hospital_id, ARRAY['admin', 'doctor', 'nurse', 'pharmacist', 'receptionist']));

REVOKE ALL ON public.discharge_workflows FROM anon, authenticated;
GRANT SELECT ON public.discharge_workflows TO authenticated;
GRANT ALL ON public.discharge_workflows TO service_role;

DO $realtime$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'discharge_workflows') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.discharge_workflows;
  END IF;
END
$realtime$;

COMMIT;

-- PostgREST keeps the old shape until it is told.
NOTIFY pgrst, 'reload schema';
