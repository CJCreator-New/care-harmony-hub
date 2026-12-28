-- =============================================================================
-- PENDING MIGRATION (not in supabase/migrations/, so nothing applies it by itself).
--
-- 20261228_critical_read_back.sql
-- A critical result is acknowledged only through the server function critical-lab-check, which
-- records who read the value back (ADR-0010). No screen updates lab_critical_alerts itself, so
-- the update policy for signed-in users goes. Reading stays as it is. The service role, which the
-- function uses, is not affected.
--
-- Deploy critical-lab-check together with this file: from this version it refuses to acknowledge
-- without a name and a confirmed read-back.
--
-- Run it again if 20261105000001 is ever applied again: that file creates the policy.
-- Safe to run twice.
-- =============================================================================

BEGIN;

DROP POLICY IF EXISTS "lab_critical_alerts_clinical_update" ON public.lab_critical_alerts;

DO $verify$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_policies
              WHERE schemaname = 'public' AND tablename = 'lab_critical_alerts'
                AND cmd IN ('UPDATE', 'ALL') AND 'service_role' <> ALL (roles)) THEN
    RAISE EXCEPTION 'lab_critical_alerts still has an update policy for signed-in users';
  END IF;
END
$verify$;

COMMIT;
