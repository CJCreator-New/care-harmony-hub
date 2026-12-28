SET ROLE authenticated;
DO $$
DECLARE
  item constant uuid := '00000000-0000-4000-8000-000000000001';
  dr constant uuid := '00000000-0000-4000-8000-0000000000d1';
  sick constant uuid := '00000000-0000-4000-8000-0000000000a1';
  dose uuid;
  visit uuid;
BEGIN
  INSERT INTO public.medication_administrations (prescription_item_id, status) VALUES (item, 'given') RETURNING id INTO dose;
  BEGIN
    INSERT INTO public.medication_administrations (prescription_item_id, status) VALUES (item, 'given');
    ASSERT false, 'the same dose was recorded twice';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.medication_administrations (id, prescription_item_id, status) VALUES (dose, item, 'given');
    ASSERT false, 'the same id was saved twice';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  -- Held, another line, an older dose entered now, and a dose some minutes after an earlier record.
  INSERT INTO public.medication_administrations (prescription_item_id, status) VALUES (item, 'held'), (gen_random_uuid(), 'given');
  INSERT INTO public.medication_administrations (prescription_item_id, status, administered_at) VALUES (item, 'given', now() - interval '6 hours');
  RESET ROLE;
  UPDATE public.medication_administrations SET created_at = now() - interval '5 minutes', administered_at = now() - interval '5 minutes' WHERE id = dose;
  SET ROLE authenticated;
  INSERT INTO public.medication_administrations (prescription_item_id, status) VALUES (item, 'given');

  INSERT INTO public.appointments (doctor_id, patient_id, scheduled_time) VALUES (dr, sick, '10:00') RETURNING id INTO visit;
  BEGIN
    INSERT INTO public.appointments (doctor_id, scheduled_time) VALUES (dr, '10:15');
    ASSERT false, 'the doctor has two visits at once';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.appointments (patient_id, scheduled_time) VALUES (sick, '09:45');
    ASSERT false, 'the patient has two visits at once';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  INSERT INTO public.appointments (doctor_id, scheduled_time) VALUES (dr, '10:30'), (NULL, '10:00'), (NULL, '10:00');
  BEGIN
    UPDATE public.appointments SET scheduled_time = '10:20' WHERE id = visit;
    ASSERT false, 'a visit was moved onto another';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  UPDATE public.appointments SET scheduled_time = '09:50', duration_minutes = 20 WHERE id = visit;
  UPDATE public.appointments SET status = 'cancelled' WHERE id = visit;
  INSERT INTO public.appointments (doctor_id, scheduled_time) VALUES (dr, '10:00');
  BEGIN
    UPDATE public.appointments SET status = 'scheduled' WHERE id = visit;
    ASSERT false, 'a cancelled visit took back a time that is booked';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  -- Past midnight, in both directions. A visit that starts when the other one ends is fine.
  INSERT INTO public.appointments (doctor_id, scheduled_date, scheduled_time, duration_minutes) VALUES (dr, '2027-01-05', '23:30', 60);
  BEGIN
    INSERT INTO public.appointments (doctor_id, scheduled_date, scheduled_time) VALUES (dr, '2027-01-06', '00:15');
    ASSERT false, 'a visit runs into one of the day before';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  INSERT INTO public.appointments (doctor_id, scheduled_date, scheduled_time) VALUES (dr, '2027-01-06', '00:30'), (dr, '2027-01-08', '00:15');
  BEGIN
    INSERT INTO public.appointments (doctor_id, scheduled_date, scheduled_time, duration_minutes) VALUES (dr, '2027-01-07', '23:30', 60);
    ASSERT false, 'a visit runs into one of the day after';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  UPDATE public.appointments SET status = 'checked_in' WHERE id = '00000000-0000-4000-8000-0000000000e2';
  UPDATE public.appointments SET status = 'completed' WHERE id = '00000000-0000-4000-8000-0000000000e2';
END $$;
SELECT 'ok';
