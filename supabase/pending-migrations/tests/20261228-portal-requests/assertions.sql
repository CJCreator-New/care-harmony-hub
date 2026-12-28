-- Acts as each patient in turn. Stops at the first rule that does not hold.
DO $$
DECLARE
  hospital constant uuid := '00000000-0000-4000-8000-0000000000f1';
  who record;
  request uuid;
  saved text;
BEGIN
  FOR who IN SELECT * FROM (VALUES
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000a1'::uuid, 'pending_confirmation'),
    ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-0000000000a2'::uuid, 'pending')
  ) AS people (user_id, patient_id, waits_as)
  LOOP
    PERFORM set_config('request.jwt.claim.sub', who.user_id, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', who.user_id, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;

    INSERT INTO public.appointment_requests (hospital_id, patient_id) VALUES (hospital, who.patient_id)
      RETURNING id, status INTO request, saved;
    ASSERT saved = who.waits_as, format('saved as %s, not %s', saved, who.waits_as);

    BEGIN
      UPDATE public.appointment_requests SET status = 'approved' WHERE id = request;
      RAISE EXCEPTION 'a patient could approve the request';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      UPDATE public.appointment_requests SET status = 'pending' WHERE id = request;
      RAISE EXCEPTION 'a patient could skip the check by the front desk';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    UPDATE public.appointment_requests SET status = 'cancelled' WHERE id = request;
    ASSERT FOUND, 'the patient could not withdraw the request';
    UPDATE public.appointment_requests SET status = 'cancelled' WHERE id = request;
    ASSERT NOT FOUND, 'a withdrawn request could still be changed';
    RESET ROLE;
  END LOOP;

  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  PERFORM set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;
  BEGIN
    INSERT INTO public.appointment_requests (hospital_id, patient_id)
      VALUES (hospital, '00000000-0000-4000-8000-0000000000a2');
    RAISE EXCEPTION 'a patient could ask for a visit for somebody else';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT 'ok';
