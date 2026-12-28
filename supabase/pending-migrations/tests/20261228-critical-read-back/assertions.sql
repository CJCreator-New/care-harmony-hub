DO $check$
DECLARE touched integer;
BEGIN
  SET LOCAL ROLE authenticated;
  ASSERT (SELECT count(*) FROM public.lab_critical_alerts) = 1, 'staff can still read the alert';
  UPDATE public.lab_critical_alerts SET acknowledged_at = now();
  GET DIAGNOSTICS touched = ROW_COUNT;
  ASSERT touched = 0, 'a signed-in user cannot acknowledge without the server function';
  RESET ROLE;
  SET LOCAL ROLE service_role;
  UPDATE public.lab_critical_alerts SET acknowledged_at = now();
  GET DIAGNOSTICS touched = ROW_COUNT;
  ASSERT touched = 1, 'the server function can';
  RESET ROLE;
END
$check$;
SELECT 'ok';
