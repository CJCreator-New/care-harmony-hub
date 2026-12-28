import { compareQueueOrder, isReadyForDoctor, type QueueEntry } from '@/hooks/useQueue';

/** Patients this doctor can see now, in the order of the queue. Another doctor's are left out. */
export const readyForMe = (
  queue: readonly QueueEntry[] | undefined,
  doctorId: string | undefined,
  exceptPatientId?: string
): QueueEntry[] =>
  (queue ?? [])
    .filter(
      (entry) =>
        entry.patient_id !== exceptPatientId &&
        isReadyForDoctor(entry) &&
        (!entry.assigned_to || entry.assigned_to === doctorId)
    )
    .sort(compareQueueOrder);
