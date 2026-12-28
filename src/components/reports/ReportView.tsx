import type { ReactNode } from 'react';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { downloadCsv, toCsv } from '@/utils/csv';
import { periodLabel, type Period } from './period';
import { csvRows, shownRows, type ReportTable } from './reportTable';

interface ReportViewProps {
  name: string;
  /** What is counted, and what is not. */
  about: string;
  period: Period;
  /** Every figure on the screen. Leave it out while they load. */
  tables?: ReportTable[];
  children: ReactNode;
}

/** One report: what it counts, the button that saves its figures, and the figures. */
export function ReportView({ name, about, period, tables, children }: ReportViewProps) {
  const { hospital } = useAuth();
  const save = () => {
    const lines = [hospital?.name ?? '', name, periodLabel(period), about].filter(Boolean);
    const file = name.toLowerCase().replace(/\s+/g, '-');
    downloadCsv(`${file}-${period.from}-to-${period.to}.csv`, toCsv(csvRows(lines, tables ?? [])));
  };

  return (
    <div className="load-in-order space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-measure min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
          {about}
        </p>
        <Button variant="outline" onClick={save} disabled={!tables}>
          <Download aria-hidden="true" />
          Export CSV
        </Button>
      </div>
      {children}
    </div>
  );
}

/** The rows of a report, exactly as they go into the file. */
export function FiguresTable({ table, className }: { table: ReportTable; className?: string }) {
  const alignment = (column: number) => (column > 0 ? 'text-right tabular-nums' : 'min-w-28');
  return (
    <Table className={className} scrollLabel={`${table.title}, table`}>
      <TableHeader>
        <TableRow>
          {table.columns.map(({ label }, index) => (
            <TableHead key={label} className={cn('whitespace-normal', alignment(index))}>
              {label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {shownRows(table).map((row, rowIndex) => (
          <TableRow key={rowIndex}>
            {row.map((cell, index) => (
              <TableCell key={table.columns[index].label} className={alignment(index)}>
                {cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** More columns than this do not fit on a phone. */
const PHONE_COLUMNS = 3;

/** A heading with a table under it. */
export function TablePanel({
  table,
  empty,
  children,
}: {
  table: ReportTable;
  /** Shown when there are no rows. */
  empty: string;
  /** What went wrong, below the figures. */
  children?: ReactNode;
}) {
  return (
    <section className="surface min-w-0 overflow-hidden">
      <PanelHeading title={table.title} note={table.note} />
      {table.rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{empty}</p>
      ) : table.columns.length <= PHONE_COLUMNS ? (
        <FiguresTable table={table} />
      ) : (
        <>
          <div className="hidden md:block">
            <FiguresTable table={table} />
          </div>
          <TableCardList className="gap-0 divide-y">
            {shownRows(table).map(([name, ...cells], rowIndex) => (
              <TableCard
                key={rowIndex}
                className="rounded-none border-0"
                title={name}
                fields={cells.map((value, index) => ({
                  label: table.columns[index + 1].label,
                  value,
                }))}
              />
            ))}
          </TableCardList>
        </>
      )}
      {children}
    </section>
  );
}

export function PanelHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="border-b px-4 py-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {note && <p className="max-w-measure text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}
