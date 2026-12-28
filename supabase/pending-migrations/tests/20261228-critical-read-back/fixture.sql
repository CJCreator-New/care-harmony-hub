-- The table and the two policies of 20261105000001, reduced to what this file touches.
CREATE TABLE public.lab_critical_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL,
  acknowledged_at timestamptz
);
ALTER TABLE public.lab_critical_alerts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.lab_critical_alerts TO authenticated, service_role;
CREATE POLICY lab_critical_alerts_clinical_select ON public.lab_critical_alerts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY lab_critical_alerts_clinical_update ON public.lab_critical_alerts
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
INSERT INTO public.lab_critical_alerts (hospital_id) VALUES (gen_random_uuid());
