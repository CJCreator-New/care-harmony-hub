-- =============================================================================
-- PENDING MIGRATION (not in supabase/migrations/, so nothing applies it by itself).
--
-- 20261228_doctor.sql
-- Lets staff read the hospital's drug interaction list, and brings the prescription state
-- machine in line with the doctor's and the pharmacist's screens.
--
-- What it does
--   1. drug_interactions: the live policy (drizzle 0017) compares profiles.id with auth.uid().
--      Those are different ids, so nobody sees a row and the hospital's own list is never used
--      in the prescribing check. Until this runs, the check says on screen that the list is
--      empty. New policy: active staff of the hospital may read it. Clients could not write to
--      it before and cannot now. The service role is not affected.
--   2. prescriptions.status: only on a database that has the state machine of
--      20261105000007_state_machines.sql (not live). That file knows fewer moves than the
--      screens make, so these are added (ADR-0004):
--        doctor
--          pending_clarification -> pending       answered the pharmacist
--          pending, pending_clarification -> cancelled
--        pharmacist
--          verified, partially_dispensed -> pending_clarification
--                                                 asks after the check, too
--          pending, pending_clarification, verified -> cancelled
--                                                 closes a prescription without medicines
--          dispensed -> verified, dispensed -> partially_dispensed,
--          partially_dispensed -> verified        the stock refused, so the record is corrected
--      Dispensing had no role rule. Now it needs the pharmacist, as on the screen.
--      pending_clarification -> verified is no longer allowed: the doctor answers first.
--
-- Run it again after 20261105000007 if that file is applied later: it puts the old rules back.
--
-- The same mix-up of ids is in the policies of drug_interaction_cache, prescription_dur_reviews
-- and prescription_approval_workflows. They are not changed here.
--
-- Safe to run twice. Checked by tests/20261228-doctor/run.sh.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS drug_interactions_hospital_scope ON public.drug_interactions;
CREATE POLICY drug_interactions_hospital_scope ON public.drug_interactions
  FOR SELECT TO authenticated
  USING (public.user_belongs_to_hospital(auth.uid(), hospital_id));

DO $upgrade$
BEGIN
  IF to_regprocedure('public.sm_check_prescription_status()') IS NULL THEN
    RAISE NOTICE '20261228_doctor: no prescription state machine here, nothing to change';
    RETURN;
  END IF;

  CREATE OR REPLACE FUNCTION public.sm_check_prescription_status()
  RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
  AS $$
  DECLARE
    v_key   text := OLD.status || '>' || NEW.status;
    v_roles text[];
  BEGIN
    CASE v_key
      WHEN 'pending>verified',
           'pending>pending_clarification',
           'verified>pending_clarification',
           'partially_dispensed>pending_clarification',
           'verified>partially_dispensed',
           'verified>dispensed',
           'partially_dispensed>dispensed',
           'dispensed>partially_dispensed',
           'dispensed>verified',
           'partially_dispensed>verified',
           'verified>cancelled' THEN
        v_roles := ARRAY['pharmacist']::text[];
      WHEN 'pending_clarification>pending' THEN
        v_roles := ARRAY['doctor']::text[];
      WHEN 'pending>cancelled',
           'pending_clarification>cancelled' THEN
        v_roles := ARRAY['doctor', 'pharmacist']::text[];
      ELSE
        RAISE EXCEPTION 'SM_ILLEGAL_TRANSITION: prescription % cannot move from status % to %',
          OLD.id, OLD.status, NEW.status
          USING ERRCODE = 'check_violation';
    END CASE;

    IF public.sm_caller_is_end_user()
       AND NOT public.sm_caller_has_role(NEW.hospital_id, v_roles) THEN
      RAISE EXCEPTION 'SM_ROLE_FORBIDDEN: the caller may not move prescription % from % to %',
        OLD.id, OLD.status, NEW.status
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN NEW;
  END
  $$;
END
$upgrade$;

COMMIT;
