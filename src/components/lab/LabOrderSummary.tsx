import { PriorityBadge } from '@/components/common/PriorityBadge';

interface LabOrderSummaryProps {
  order: {
    test_name?: string | null;
    priority?: string | null;
    patient_id?: string;
    patient?: { first_name: string; last_name: string; mrn?: string | null } | null;
  };
  children?: React.ReactNode;
}

/** Who and what a lab dialog is about, so the wrong order is noticed before anything is saved. */
export function LabOrderSummary({ order, children }: LabOrderSummaryProps) {
  const { patient } = order;
  return (
    <div className="space-y-1 rounded-lg border bg-muted px-4 py-3 text-sm">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{order.test_name}</span>
        <PriorityBadge priority={order.priority} />
      </p>
      <p className="flex flex-wrap gap-x-3">
        <span>{patient ? `${patient.first_name} ${patient.last_name}` : order.patient_id}</span>
        {patient && (
          <span className="identifier text-muted-foreground">
            {patient.mrn || 'MRN not recorded'}
          </span>
        )}
      </p>
      {children}
    </div>
  );
}
