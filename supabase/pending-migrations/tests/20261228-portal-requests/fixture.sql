-- The table, the lookups and the two rules of 20261105000004, and the trigger of 20261113000001,
-- reduced to what this file touches.
CREATE TABLE public.patients (
  id uuid PRIMARY KEY, hospital_id uuid NOT NULL, user_id uuid, is_identity_verified boolean NOT NULL
);
INSERT INTO public.patients VALUES
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000001', false),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-000000000002', true);

CREATE FUNCTION public.my_patient_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT id FROM public.patients WHERE user_id = auth.uid() $$;
CREATE FUNCTION public.patient_hospital_id(_patient_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$ SELECT hospital_id FROM public.patients WHERE id = _patient_id $$;

CREATE TABLE public.appointment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL, patient_id uuid NOT NULL, status text DEFAULT 'pending'
);
ALTER TABLE public.appointment_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.appointment_requests TO authenticated;
CREATE POLICY s004_appointment_requests_self_select ON public.appointment_requests
  FOR SELECT TO authenticated USING (patient_id IN (SELECT public.my_patient_ids()));
CREATE POLICY s004_appointment_requests_self_insert ON public.appointment_requests
  FOR INSERT TO authenticated WITH CHECK (
    patient_id IN (SELECT public.my_patient_ids())
    AND hospital_id = public.patient_hospital_id(patient_id)
    AND coalesce(status, 'pending') = 'pending');
CREATE POLICY s004_appointment_requests_self_cancel ON public.appointment_requests
  FOR UPDATE TO authenticated
  USING (patient_id IN (SELECT public.my_patient_ids()) AND coalesce(status, 'pending') = 'pending')
  WITH CHECK (patient_id IN (SELECT public.my_patient_ids())
    AND hospital_id = public.patient_hospital_id(patient_id)
    AND status IN ('pending', 'cancelled'));

CREATE FUNCTION public.enforce_tier1_booking_status() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.status := (SELECT CASE WHEN is_identity_verified THEN 'pending' ELSE 'pending_confirmation' END
                   FROM public.patients WHERE id = NEW.patient_id);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_enforce_tier1_booking_status BEFORE INSERT ON public.appointment_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_tier1_booking_status();
