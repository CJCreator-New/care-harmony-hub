import type { ReactNode } from 'react';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { AllergyLine } from './AllergyLine';

interface DoseSummaryProps {
  patient: {
    first_name: string;
    last_name: string;
    mrn?: string | null;
    date_of_birth?: string | null;
    gender?: string | null;
    allergies?: string[] | null;
  };
  medicationName: string;
  dosage: string;
  frequency?: string | null;
  instructions?: string | null;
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
  instructions,
  badge,
  children,
}: DoseSummaryProps) {
  return (
    <div className="space-y-3 rounded-xl bg-muted p-4">
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 break-words text-base font-semibold">{fullName(patient)}</p>
          <p className="text-sm text-muted-foreground">
            {ageAndSex(patient.date_of_birth, patient.gender)}
          </p>
        </div>
        <AllergyLine allergies={patient.allergies} sayWhenNone />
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
        {instructions && <p className="mt-1 break-words text-sm">{instructions}</p>}
      </div>
      {children}
    </div>
  );
}
