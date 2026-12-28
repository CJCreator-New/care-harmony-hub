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

interface BillCardProps {
  patient?: PatientName | null;
  amountLabel: string;
  amount: string;
  /** The one thing to do next. */
  action?: ReactNode;
  status: ReactNode;
  /** Shown beside the small print, such as the button that prints. */
  aside?: ReactNode;
  children: ReactNode;
}

/** One row on a phone: who, how much and what to do come first, the rest is small print. */
export const BillCard = ({
  patient,
  amountLabel,
  amount,
  action,
  status,
  aside,
  children,
}: BillCardProps) => (
  <div className="surface min-w-0 space-y-3 p-4 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <div className="min-w-0 flex-1 basis-32">
        <PatientCell patient={patient} />
      </div>
      <p>
        <span className="block text-xs text-muted-foreground">{amountLabel}</span>
        <span className="text-lg font-semibold tabular-nums">{amount}</span>
      </p>
    </div>
    {action && <div className="grid sm:flex sm:justify-end">{action}</div>}
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-40 space-y-1 text-xs text-muted-foreground">
        <div className="text-foreground">{status}</div>
        {children}
      </div>
      {aside}
    </div>
  </div>
);

/** Moves the rows that need someone to the top and keeps the order within each half. */
export const needsActionFirst = <T,>(rows: T[], needsAction: (row: T) => boolean) => [
  ...rows.filter(needsAction),
  ...rows.filter((row) => !needsAction(row)),
];
