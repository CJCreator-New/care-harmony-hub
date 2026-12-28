-- =============================================================================
-- PENDING MIGRATION (not in supabase/migrations/, so nothing applies it by itself).
--
-- 20261228_no_double_records.sql
-- The app looks for an earlier dose, and for a clashing appointment, before it saves. Two people
-- who press at the same moment both find nothing, and both are saved. Here the second one waits
-- for the first and is then refused, with SQLSTATE 23P01, which the app explains.
--
--  * Doses. The full rule of "too early" stays in the app: it reads the frequency of the order.
--    This file only stops the same dose from being written down twice: the same line of a
--    prescription, given within 30 minutes of the other, and both saved within one minute.
--    Doses that are really minutes apart, and older ones entered one after another, still pass.
--  * Appointments. A doctor or a patient cannot have two that overlap, past midnight too. Existing overlaps stay,
--    and their status can change: the rule looks at a new appointment, one that moves, and one
--    that takes its time back after it was cancelled.
--
-- Needs nothing else, and can be applied at any time. Safe to run twice.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.refuse_double_dose() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status NOT IN ('given', 'administered') OR NEW.prescription_item_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- Held until the end of the transaction. The next statement then sees what the other one saved.
  PERFORM pg_advisory_xact_lock(hashtextextended('dose:' || NEW.prescription_item_id, 0));
  IF EXISTS (
    SELECT 1 FROM public.medication_administrations AS other
     WHERE other.prescription_item_id = NEW.prescription_item_id
       AND other.id <> NEW.id
       AND other.status IN ('given', 'administered')
       AND other.created_at > clock_timestamp() - interval '1 minute'
       AND other.administered_at > NEW.administered_at - interval '30 minutes'
       AND other.administered_at < NEW.administered_at + interval '30 minutes'
  ) THEN
    RAISE EXCEPTION 'This dose was recorded a moment ago' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refuse_double_dose() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_refuse_double_dose ON public.medication_administrations;
CREATE TRIGGER trg_refuse_double_dose BEFORE INSERT ON public.medication_administrations
  FOR EACH ROW EXECUTE FUNCTION public.refuse_double_dose();

CREATE OR REPLACE FUNCTION public.refuse_overlapping_appointment() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  who text;
  starts timestamp := NEW.scheduled_date::date + NEW.scheduled_time::time;
  ends timestamp := starts + make_interval(mins => coalesce(NEW.duration_minutes, 30));
BEGIN
  IF NEW.status::text NOT IN ('scheduled', 'checked_in', 'in_progress') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.status::text IN ('scheduled', 'checked_in', 'in_progress')
     AND (OLD.doctor_id, OLD.patient_id, OLD.scheduled_date, OLD.scheduled_time, OLD.duration_minutes)
         IS NOT DISTINCT FROM
         (NEW.doctor_id, NEW.patient_id, NEW.scheduled_date, NEW.scheduled_time, NEW.duration_minutes)
  THEN
    RETURN NEW;
  END IF;
  -- Always in the same order, so that two bookings cannot wait for each other.
  FOR who IN
    SELECT key FROM (VALUES ('doctor:' || NEW.doctor_id), ('patient:' || NEW.patient_id)) AS keys (key)
     WHERE key IS NOT NULL ORDER BY key
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(who, 0));
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM public.appointments AS other
     WHERE other.hospital_id = NEW.hospital_id
       -- The days around it as well: a visit can run past midnight.
       AND other.scheduled_date BETWEEN NEW.scheduled_date - 1 AND NEW.scheduled_date + 1
       AND other.id <> NEW.id
       AND other.status::text IN ('scheduled', 'checked_in', 'in_progress')
       AND (other.doctor_id = NEW.doctor_id OR other.patient_id = NEW.patient_id)
       AND other.scheduled_date::date + other.scheduled_time::time < ends
       AND starts < other.scheduled_date::date + other.scheduled_time::time
                    + make_interval(mins => coalesce(other.duration_minutes, 30))
  ) THEN
    RAISE EXCEPTION 'This time was booked a moment ago' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refuse_overlapping_appointment() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_refuse_overlapping_appointment ON public.appointments;
CREATE TRIGGER trg_refuse_overlapping_appointment
  BEFORE INSERT OR UPDATE OF doctor_id, patient_id, scheduled_date, scheduled_time, duration_minutes, status
  ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.refuse_overlapping_appointment();

COMMIT;
