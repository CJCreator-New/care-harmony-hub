import type { ReactNode } from 'react';

interface DoseSummaryProps {
  patient: { first_name: string; last_name: string; mrn?: string | null };
  medicationName: string;
  dosage: string;
  frequency?: string | null;
  /** A high-alert or PRN badge. */
  badge?: ReactNode;
  children?: ReactNode;
}

/** Who gets what. The largest text in every medication dialog; it wraps and is never cut off. */
export function DoseSummary({
  patient,
  medicationName,
  dosage,
  frequency,
  badge,
  children,
}: DoseSummaryProps) {
  return (
    <div className="space-y-3 rounded-xl bg-muted p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-words text-base font-semibold">
          {patient.first_name} {patient.last_name}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">MRN </span>
          <span className="identifier">{patient.mrn || 'N/A'}</span>
        </p>
      </div>
      <div className="border-t border-border-strong pt-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="min-w-0 break-words text-lg font-semibold">{medicationName}</p>
          {badge}
        </div>
        <p className="mt-1 break-words text-2xl font-semibold">
          <span className="sr-only">Dose </span>
          <span className="identifier">{dosage}</span>
          {frequency && (
            <span className="ml-3 text-base font-normal text-muted-foreground">{frequency}</span>
          )}
        </p>
      </div>
      {children}
    </div>
  );
}
