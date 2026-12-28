import type { ReactNode } from 'react';

import { formatCurrency } from '@/lib/format';

/** The one figure a payment dialog is about. It wraps on a narrow screen and is never cut off. */
export const AmountDue = ({
  label,
  amount,
  children,
}: {
  label: string;
  amount: number;
  children?: ReactNode;
}) => (
  <div className="rounded-xl bg-muted px-4 py-3">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="break-words text-3xl font-semibold tabular-nums">{formatCurrency(amount)}</p>
    {children && <div className="mt-1 break-words text-sm">{children}</div>}
  </div>
);

export interface MoneyLine {
  label: string;
  value: number | string;
  /** The line the others add up to. */
  isTotal?: boolean;
}

/** Labelled amounts that add up, right-aligned so the digits line up. */
export const MoneyLines = ({ lines }: { lines: MoneyLine[] }) => (
  <dl className="space-y-1.5 text-sm">
    {lines.map(({ label, value, isTotal }) => (
      <div
        key={label}
        className={
          isTotal
            ? 'flex flex-wrap justify-between gap-x-4 border-t pt-2 text-base font-semibold'
            : 'flex flex-wrap justify-between gap-x-4'
        }
      >
        <dt className={isTotal ? undefined : 'text-muted-foreground'}>{label}</dt>
        <dd className="ml-auto tabular-nums">
          {typeof value === 'number' ? formatCurrency(value) : value}
        </dd>
      </div>
    ))}
  </dl>
);
