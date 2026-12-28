import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatClock, formatDay, patientStatus } from '@/components/patient/patientFormat';

export function PatientStatusBadge({
  kind,
  status,
}: {
  kind: Parameters<typeof patientStatus>[0];
  status: string;
}) {
  const { label, variant } = patientStatus(kind, status);
  return (
    <Badge variant={variant} className="whitespace-normal">
      {label}
    </Badge>
  );
}

interface VisitSummaryProps {
  visit: {
    scheduled_date: string;
    scheduled_time?: string | null;
    appointment_type?: string | null;
    reason_for_visit?: string | null;
    status: string;
    doctor?: { first_name: string; last_name: string } | null;
  };
}

/** One visit: when, with whom, why. */
export function VisitSummary({ visit }: VisitSummaryProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="font-semibold">
          {formatDay(visit.scheduled_date)}
          {visit.scheduled_time && <>, {formatClock(visit.scheduled_time)}</>}
        </p>
        <p className="break-words">
          <span className="first-letter:uppercase inline-block">
            {visit.appointment_type || 'Visit'}
          </span>
          {visit.doctor && (
            <>
              {' '}
              with Dr. {visit.doctor.first_name} {visit.doctor.last_name}
            </>
          )}
        </p>
        {visit.reason_for_visit && (
          <p className="break-words text-muted-foreground">Reason: {visit.reason_for_visit}</p>
        )}
      </div>
      <PatientStatusBadge kind="appointment" status={visit.status} />
    </div>
  );
}

interface MedicineProps {
  item: {
    medication_name: string;
    dosage?: string | null;
    frequency?: string | null;
    duration?: string | null;
    instructions?: string | null;
  };
}

/** One medicine as a patient needs it: how much, when, for how long, how. Values are shown as prescribed. */
export function MedicineDirections({ item }: MedicineProps) {
  const rows: [string, ReactNode][] = [
    ['How much', item.dosage],
    ['When', item.frequency],
    ['For how long', item.duration],
    ['How to take it', item.instructions],
  ];
  return (
    <div className="min-w-0">
      <p className="break-words font-semibold">{item.medication_name}</p>
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}
