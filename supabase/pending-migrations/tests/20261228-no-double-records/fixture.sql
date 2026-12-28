-- The two tables, reduced to what the file reads.
CREATE TYPE public.appointment_status AS ENUM
  ('scheduled', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show');
CREATE TABLE public.medication_administrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), prescription_item_id uuid, status text NOT NULL,
  administered_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hospital_id int NOT NULL DEFAULT 1,
  doctor_id uuid, patient_id uuid NOT NULL DEFAULT gen_random_uuid(), scheduled_date date NOT NULL DEFAULT '2027-01-04',
  scheduled_time time NOT NULL, duration_minutes int DEFAULT 30,
  status public.appointment_status DEFAULT 'scheduled'
);
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated;
-- An overlap from before the rule. It must not block daily work.
INSERT INTO public.appointments (id, doctor_id, scheduled_time) VALUES
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000d9', '09:00'),
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-4000-8000-0000000000d9', '09:10');
