-- Test fixture for 20261228_doctor.sql. NOT a migration: run.sh applies it to a throwaway
-- PostgreSQL that already has scripts/db/supabase-compat-shim.sql.
-- profiles.id ends in 1x and profiles.user_id in 2x, so that a mix-up of the two fails a test.
CREATE TYPE public.app_role AS ENUM ('admin', 'doctor', 'pharmacist', 'patient');
CREATE TABLE public.hospitals (id uuid PRIMARY KEY);
CREATE TABLE public.profiles (id uuid PRIMARY KEY, user_id uuid NOT NULL UNIQUE, hospital_id uuid, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, hospital_id uuid);
CREATE TABLE public.drug_interactions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, drug1_name text, drug2_name text);
CREATE TABLE public.prescriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid, status text NOT NULL DEFAULT 'pending');
CREATE TABLE public.prescription_approval_workflows (id uuid PRIMARY KEY, hospital_id uuid, status text, current_step text);
CREATE TABLE public.discharge_workflows (id uuid PRIMARY KEY, hospital_id uuid, status text, current_step text, initiated_by uuid);

-- Same rule as 20261105000004_role_aware_rls.sql, which is live: active staff only.
CREATE FUNCTION public.user_belongs_to_hospital(_user_id uuid, _hospital_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.user_id = r.user_id
                  WHERE r.user_id = _user_id AND r.hospital_id = _hospital_id AND r.role::text <> 'patient' AND p.is_active)
$$;

-- As live (drizzle 0017).
ALTER TABLE public.drug_interactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY drug_interactions_hospital_scope ON public.drug_interactions
  USING (hospital_id = (SELECT hospital_id FROM public.profiles WHERE id = auth.uid()));
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.drug_interactions, public.prescriptions TO authenticated;

INSERT INTO public.hospitals VALUES ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1');
INSERT INTO public.profiles VALUES
  ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.user_roles VALUES
  ('00000000-0000-0000-0000-000000000021', 'doctor', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000022', 'pharmacist', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000023', 'patient', '00000000-0000-0000-0000-0000000000a1');
INSERT INTO public.drug_interactions (hospital_id, drug1_name, drug2_name) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Warfarin', 'Ibuprofen'),
  ('00000000-0000-0000-0000-0000000000b1', 'Metformin', 'Iodinated Contrast');
