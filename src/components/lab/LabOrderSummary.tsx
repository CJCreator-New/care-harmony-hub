import { PriorityBadge } from '@/components/common/PriorityBadge';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';

interface LabOrderSummaryProps {
  order: {
    test_name?: string | null;
    priority?: string | null;
    patient?: {
      first_name: string;
      last_name: string;
      mrn?: string | null;
      date_of_birth?: string | null;
      gender?: string | null;
    } | null;
  };
  children?: React.ReactNode;
}

/** Who and what a lab dialog is about, so the wrong order is noticed before anything is saved. */
export function LabOrderSummary({ order, children }: LabOrderSummaryProps) {
  const { patient } = order;
  return (
    <div className="space-y-1 rounded-lg border bg-muted px-4 py-3 text-sm">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-base font-semibold">
          {patient ? fullName(patient) : 'Name not recorded'}
        </span>
        <PriorityBadge priority={order.priority} />
      </p>
      <p className="flex flex-wrap gap-x-3 text-muted-foreground">
        <span className="identifier">{patient?.mrn || 'MRN not recorded'}</span>
        <span>{patient && ageAndSex(patient.date_of_birth, patient.gender)}</span>
      </p>
      <p className="break-words font-medium">{order.test_name}</p>
      {children}
    </div>
  );
}
