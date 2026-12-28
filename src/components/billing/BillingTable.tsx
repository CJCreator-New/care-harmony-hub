import type { ReactNode } from 'react';

import { fullName } from '@/components/patients/patientFormat';
import { Skeleton } from '@/components/ui/skeleton';
import { TableHead } from '@/components/ui/table';

/** Pieces that the three lists of the billing page share. */

interface PatientName {
  first_name: string;
  last_name: string;
  mrn: string;
}

export const PatientCell = ({ patient }: { patient?: PatientName | null }) => (
  <>
    <span className="block break-words font-medium">
      {patient ? fullName(patient) : 'Patient name not available'}
    </span>
    <span className="identifier block text-muted-foreground">{patient?.mrn}</span>
  </>
);

export const RowsSkeleton = ({ label }: { label: string }) => (
  <div role="status" aria-label={label} className="surface divide-y">
    {Array.from({ length: 6 }, (_, index) => (
      <div key={index} className="flex items-center gap-6 px-4 py-4">
        <Skeleton className="h-4 flex-1" />
        <Skeleton className="hidden h-4 w-24 md:block" />
        <Skeleton className="h-4 w-20" />
      </div>
    ))}
  </div>
);

export const MoneyHead = ({ children }: { children: ReactNode }) => (
  <TableHead className="text-right">{children}</TableHead>
);
export const MONEY = 'whitespace-nowrap text-right tabular-nums';

/** The figure a card leads with. Wraps instead of being cut off. */
export const CardAmount = ({ children }: { children: ReactNode }) => (
  <span className="break-words text-lg font-semibold tabular-nums">{children}</span>
);

/** Moves the rows that need someone to the top and keeps the order within each half. */
export const needsActionFirst = <T,>(rows: T[], needsAction: (row: T) => boolean) => [
  ...rows.filter(needsAction),
  ...rows.filter((row) => !needsAction(row)),
];
