/**
 * What is in stock, what is low and what runs out of date. The one rule for the inventory page,
 * the pharmacist dashboard (through `src/components/inventory/stock.ts`) and `check-low-stock`.
 *
 * One `medications` row is one batch. Rows with the same name, strength and form are one product.
 * Units that are out of date never count as stock.
 *
 * This file must stay free of imports and of Deno and browser globals: both sides load it.
 */
export interface StockRow {
  id: string;
  name: string;
  strength: string | null;
  form: string | null;
  current_stock: number;
  minimum_stock: number;
  expiry_date: string | null;
}

export type StockLevel = 'out' | 'low' | 'ok';

export interface Product<T extends StockRow = StockRow> {
  key: string;
  /** What to use first comes first. Empty batches go last. */
  batches: T[];
  /** Units that may be given to a patient. */
  usable: number;
  /** Units still on the shelf that are out of date. */
  expired: number;
  /** Units that go out of date within 30 days. They still count as usable. */
  expiring: number;
  minimum: number;
  level: StockLevel;
  /** How many to order: up to twice the minimum. 0 when nothing is needed. */
  toOrder: number;
}

const EXPIRY_NOTICE_DAYS = 30;

const tidy = (text: string | null | undefined) => (text ?? '').toLowerCase().replace(/\s+/g, '');

/** "Metformin", "500 mg", "Tablet" and "metformin", "500mg", "tablet" are one product. */
export const productKey = (row: Pick<StockRow, 'name' | 'strength' | 'form'>) =>
  [row.name, row.strength, row.form].map(tidy).join('|');

/** A medicine can be used up to and including its expiry date. `today` is `yyyy-MM-dd`. */
export const isOutOfDate = (row: Pick<StockRow, 'expiry_date'>, today: string) =>
  !!row.expiry_date && row.expiry_date.slice(0, 10) < today;

function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const isExpiringSoon = (row: Pick<StockRow, 'expiry_date'>, today: string) =>
  !!row.expiry_date &&
  !isOutOfDate(row, today) &&
  row.expiry_date.slice(0, 10) <= addDays(today, EXPIRY_NOTICE_DAYS);

const units = (rows: readonly StockRow[]) => rows.reduce((sum, row) => sum + row.current_stock, 0);

const byUse = (a: StockRow, b: StockRow) =>
  Number(a.current_stock <= 0) - Number(b.current_stock <= 0) ||
  (a.expiry_date ?? '9999').localeCompare(b.expiry_date ?? '9999');

/** One entry for each product, in the order in which the rows arrive. */
export function productsOf<T extends StockRow>(rows: readonly T[], today: string): Product<T>[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = productKey(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, batches]) => {
    const usable = units(batches.filter((row) => !isOutOfDate(row, today)));
    const minimum = Math.max(...batches.map((row) => row.minimum_stock));
    const level = usable <= 0 ? 'out' : usable <= minimum ? 'low' : 'ok';
    return {
      key,
      batches: [...batches].sort(byUse),
      usable,
      expired: units(batches.filter((row) => isOutOfDate(row, today))),
      expiring: units(batches.filter((row) => isExpiringSoon(row, today))),
      minimum,
      level,
      toOrder: level === 'ok' ? 0 : Math.max(0, minimum * 2 - usable),
    };
  });
}

export interface StockCounts {
  total: number;
  out: number;
  low: number;
  expiring: number;
  expired: number;
}

/** Counts products, not batches. */
export const countStock = (products: readonly Product[]): StockCounts => ({
  total: products.length,
  out: products.filter((product) => product.level === 'out').length,
  low: products.filter((product) => product.level === 'low').length,
  expiring: products.filter((product) => product.expiring > 0).length,
  expired: products.filter((product) => product.expired > 0).length,
});
