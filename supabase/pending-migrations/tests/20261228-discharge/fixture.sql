-- Test fixture for 20261228_discharge.sql. NOT a migration: run.sh applies it to a throwaway
-- PostgreSQL that already has scripts/db/supabase-compat-shim.sql.
-- Two hospitals, one person per role, three patients, and the tables around the discharge.

CREATE TYPE public.app_role AS ENUM ('admin', 'doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician', 'patient');

CREATE TABLE public.hospitals (id uuid PRIMARY KEY, name text);
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY, user_id uuid NOT NULL UNIQUE, hospital_id uuid REFERENCES public.hospitals(id),
  first_name text NOT NULL, last_name text NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, hospital_id uuid);
CREATE TABLE public.patients (id uuid PRIMARY KEY, hospital_id uuid NOT NULL, first_name text, last_name text, user_id uuid);
CREATE TABLE public.consultations (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, patient_id uuid NOT NULL,
  total numeric NOT NULL DEFAULT 0, paid_amount numeric NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'pending');
CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(user_id),
  hospital_id uuid, action_type text NOT NULL, entity_type text, entity_id uuid, details jsonb,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id uuid NOT NULL, action_type text, resource_type text,
  resource_id uuid, performed_by uuid, details jsonb);

CREATE FUNCTION public.touch_row_updated_at() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- Same rule as 20261105000004_role_aware_rls.sql, which is live.
CREATE FUNCTION public.is_active_staff_of(_hospital_id uuid, _roles text[] DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.user_id = r.user_id
                  WHERE r.user_id = auth.uid() AND r.hospital_id = _hospital_id AND r.role::text <> 'patient'
                    AND p.is_active AND (_roles IS NULL OR r.role::text = ANY (_roles)))
$$;

INSERT INTO public.hospitals VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'A'), ('00000000-0000-0000-0000-0000000000b1', 'B');

-- profiles.id ends in 1x, profiles.user_id in 2x, so that a mix-up of the two fails a test.
INSERT INTO public.profiles (id, user_id, hospital_id, first_name, last_name, is_active) VALUES
  ('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-0000000000a1', 'Dev',    'Doctor',     true),
  ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000a1', 'Priya',  'Pharmacist', true),
  ('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-0000000000a1', 'Rohan',  'Reception',  true),
  ('00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-0000000000a1', 'Nisha',  'Nurse',      true),
  ('00000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-000000000025', '00000000-0000-0000-0000-0000000000a1', 'Lata',   'Lab',        true),
  ('00000000-0000-0000-0000-000000000016', '00000000-0000-0000-0000-000000000026', '00000000-0000-0000-0000-0000000000a1', 'Old',    'Nurse',      false),
  ('00000000-0000-0000-0000-000000000017', '00000000-0000-0000-0000-000000000027', '00000000-0000-0000-0000-0000000000a1', 'Other',  'Doctor',     true),
  ('00000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000000028', '00000000-0000-0000-0000-0000000000b1', 'Far',    'Pharmacist', true);
INSERT INTO public.user_roles (user_id, role, hospital_id) VALUES
  ('00000000-0000-0000-0000-000000000021', 'doctor',         '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000022', 'pharmacist',     '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000023', 'receptionist',   '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000024', 'nurse',          '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000025', 'lab_technician', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000026', 'nurse',          '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000027', 'doctor',         '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-000000000028', 'pharmacist',     '00000000-0000-0000-0000-0000000000b1');
INSERT INTO public.patients (id, hospital_id, first_name, last_name) VALUES
  ('00000000-0000-0000-0000-000000000031', '00000000-0000-0000-0000-0000000000a1', 'Meena', 'Rao'),
  ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-0000000000a1', 'Arjun', 'Shah'),
  ('00000000-0000-0000-0000-000000000033', '00000000-0000-0000-0000-0000000000a1', 'Old',   'Row');
