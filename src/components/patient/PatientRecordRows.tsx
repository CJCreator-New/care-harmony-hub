import { Badge } from '@/components/ui/badge';
import {
  missingDirections,
  plainDirections,
  type DirectionParts,
} from '@/lib/clinical/plainDirections';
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
  item: DirectionParts & { medication_name: string };
  /** For example "Given on 17 Mar 2026". */
  note?: string;
}

/** One medicine and how to take it, in plain words. What is not written is said, never guessed. */
export function MedicineDirections({ item, note }: MedicineProps) {
  const directions = plainDirections(item);
  const missing = missingDirections(item);
  return (
    <div className="min-w-0">
      <p className="break-words font-semibold">{item.medication_name}</p>
      {directions && <p className="break-words">{directions}</p>}
      {missing && <p className="font-medium text-warning">{missing}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
