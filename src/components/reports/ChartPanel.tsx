import type { ReactElement, ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { EmptyState } from '@/components/ui/empty-state';
import { ChartSkeleton, useRecharts } from '@/components/ui/lazy-chart';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type Recharts = typeof import('recharts');

/** One colour per measure, the same in every chart, whatever the order it is drawn in. */
export const CHART_COLOR = {
  consultations: 'hsl(var(--chart-1))',
  prescriptions: 'hsl(var(--chart-2))',
  appointments: 'hsl(var(--chart-3))',
  patients: 'hsl(var(--chart-4))',
  revenue: 'hsl(var(--chart-5))',
  completed: 'hsl(var(--chart-6))',
};

const axisText = { fill: 'hsl(var(--muted-foreground))', fontSize: 12 };

export const axisProps = { tick: axisText, tickLine: false, axisLine: false } as const;
export const gridProps = { stroke: 'hsl(var(--border))', vertical: false } as const;
export const tooltipProps = {
  cursor: { fill: 'hsl(var(--muted))', stroke: 'hsl(var(--border))' },
  contentStyle: {
    backgroundColor: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '8px',
    color: 'hsl(var(--popover-foreground))',
  },
};

export const legendProps = {
  wrapperStyle: { fontSize: 12 },
  formatter: (name: string) => <span className="text-foreground">{name}</span>,
};

interface ChartPanelProps {
  title: string;
  description?: string;
  /** Used in "Could not load …" and in the chart's accessible name. */
  resource: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  isEmpty: boolean;
  empty: string;
  /** The same figures as text, for screen readers and for exact values. */
  table: { columns: string[]; rows: ReactNode[][] };
  height?: number;
  children: (recharts: Recharts) => ReactElement;
}

/** A chart with its loading, failed and empty states, and the same figures as a table. */
export function ChartPanel({
  title,
  description,
  resource,
  isLoading,
  isError,
  onRetry,
  isEmpty,
  empty,
  table,
  height = 300,
  children,
}: ChartPanelProps) {
  const { components, loading: chartsLoading } = useRecharts();

  return (
    <section className="surface min-w-0">
      <div className="border-b px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="p-4">
        {isError ? (
          <DataError resource={resource} onRetry={onRetry} />
        ) : isLoading ? (
          <div role="status" aria-label={`Loading ${resource}`}>
            <ChartSkeleton />
          </div>
        ) : isEmpty ? (
          <EmptyState icon={BarChart3} title={empty} />
        ) : (
          <>
            {chartsLoading ? (
              <ChartSkeleton />
            ) : components ? (
              <div
                role="img"
                aria-label={`Chart of ${resource}. The same figures are in the table below.`}
              >
                <components.ResponsiveContainer width="100%" height={height}>
                  {children(components)}
                </components.ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                The chart could not be drawn. The figures are in the table.
              </p>
            )}
            <details className="mt-3 text-sm">
              <summary className="w-fit cursor-pointer rounded font-medium text-primary">
                Show as table
              </summary>
              <Table className="mt-2" scrollLabel={`${title}, as a table`}>
                <TableHeader>
                  <TableRow>
                    {table.columns.map((column, index) => (
                      <TableHead key={column} className={index > 0 ? 'text-right' : undefined}>
                        {column}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {table.rows.map((row, rowIndex) => (
                    <TableRow key={rowIndex}>
                      {row.map((cell, index) => (
                        <TableCell
                          key={table.columns[index]}
                          className={index > 0 ? 'text-right tabular-nums' : undefined}
                        >
                          {cell}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </details>
          </>
        )}
      </div>
    </section>
  );
}
