import { formatCurrency, formatNumber } from '@/lib/format';

/** One table of a report. The page and the CSV file are both made from it, so they always agree. */
export interface ReportTable {
  title: string;
  /** What is counted, and what is not. */
  note?: string;
  columns: { label: string; money?: boolean; unit?: string }[];
  /** `null`: not recorded. `undefined`: could not be read. Neither is ever shown as 0. */
  rows: (string | number | null | undefined)[][];
}

const missing = (cell: null | undefined) => (cell === null ? 'Not recorded' : 'Not loaded');

/** The table as text for the screen: ₹ with Indian grouping. */
export const shownRows = ({ columns, rows }: ReportTable): string[][] =>
  rows.map((row) =>
    row.map((cell, index) => {
      if (cell === null || cell === undefined) return missing(cell);
      if (typeof cell === 'string') return cell;
      const { money, unit } = columns[index];
      if (money) return formatCurrency(cell);
      return unit ? `${formatNumber(cell)} ${unit}` : formatNumber(cell);
    })
  );

const heading = ({ label, money, unit }: ReportTable['columns'][number]): string =>
  money ? `${label} (₹)` : unit ? `${label} (${unit})` : label;

/** The same tables for a spreadsheet: amounts are plain numbers, with the unit in the heading. */
export const csvRows = (about: string[], tables: ReportTable[]): (string | number)[][] => [
  ...about.map((line) => [line]),
  ...tables.flatMap(({ title, note, columns, rows }) => [
    [],
    [title],
    ...(note ? [[note]] : []),
    columns.map(heading),
    ...rows.map((row) => row.map((cell) => cell ?? missing(cell))),
  ]),
];
