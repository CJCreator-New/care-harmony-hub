import type { QueryClient } from '@tanstack/react-query';

/** First part of the key of every query that carries a patient's allergies or medicines. */
const CARRIES_PATIENT_RECORD = new Set([
  'patient',
  'patients',
  'patients-ready-for-doctor',
  'queue',
  'prescriptions',
  'pending-prescriptions',
  'medication-administrations',
  'order-safety',
  'consultation',
  'consultations',
  'pending-clinical-reviews',
  'lab-orders',
  'discharges',
  'discharge-medicines',
]);

/** After a change to allergies or medicines: an old list on another screen is a safety risk. */
export const refreshPatientRecord = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey }) => CARRIES_PATIENT_RECORD.has(String(queryKey[0])),
  });
