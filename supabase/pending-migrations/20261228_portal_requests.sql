-- =============================================================================
-- PENDING MIGRATION (not in supabase/migrations/, so nothing applies it by itself).
--
-- 20261228_portal_requests.sql
-- Run it in the same sitting as supabase/migrations/20261113000001. That file saves the request
-- of a patient whose identity nobody has checked as 'pending_confirmation' (ADR-0015), and the
-- access rules of 20261105000004 only let a patient save 'pending'. Without this file such a
-- patient can neither ask for a visit nor withdraw the request.
--
-- A patient may save a request that waits for the front desk, and may withdraw one that still
-- waits. Nothing else: a change back to 'pending' would skip the check by the front desk.
--
-- It runs before 20261113000001 too, and changes nothing then for a request that is 'pending'.
-- Run it again if 20261105000004 is ever applied again: that file creates the old rules.
-- Safe to run twice.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS s004_appointment_requests_self_insert ON public.appointment_requests;
CREATE POLICY s004_appointment_requests_self_insert ON public.appointment_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    patient_id IN (SELECT public.my_patient_ids())
    AND hospital_id = public.patient_hospital_id(patient_id)
    AND coalesce(status, 'pending') IN ('pending', 'pending_confirmation')
  );

DROP POLICY IF EXISTS s004_appointment_requests_self_cancel ON public.appointment_requests;
CREATE POLICY s004_appointment_requests_self_cancel ON public.appointment_requests
  FOR UPDATE TO authenticated
  USING (
    patient_id IN (SELECT public.my_patient_ids())
    AND coalesce(status, 'pending') IN ('pending', 'pending_confirmation')
  )
  WITH CHECK (
    patient_id IN (SELECT public.my_patient_ids())
    AND hospital_id = public.patient_hospital_id(patient_id)
    AND status = 'cancelled'
  );

COMMIT;
