import { byUrgencyThenAge } from '@/components/lab/priorityOrder';

interface QueuedPrescription {
  status: string;
  created_at: string;
}

export function priorityOf(prescription: any): string {
  return prescription.priority || prescription.metadata?.priority || 'normal';
}

const isClosed = ({ status }: QueuedPrescription) =>
  status === 'dispensed' || status === 'cancelled';

/** Open prescriptions first: most urgent, then longest waiting. Closed ones follow, newest first. */
export function sortPrescriptionQueue<T extends QueuedPrescription>(prescriptions: readonly T[]) {
  return [...prescriptions].sort((a, b) => {
    if (isClosed(a) !== isClosed(b)) return isClosed(a) ? 1 : -1;
    if (isClosed(a)) return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    return byUrgencyThenAge(
      { priority: priorityOf(a), created_at: a.created_at },
      { priority: priorityOf(b), created_at: b.created_at }
    );
  });
}
