import { endOfMonth, format, isValid, parseISO } from 'date-fns';

import { formatCurrency } from '@/lib/currency';
import type { Medication } from '@/lib/hooks/pharmacy';

import {
  isExpiringSoon,
  isOutOfDate,
  productsOf,
  type Product,
} from '../../../supabase/functions/_shared/stockLevels';

export {
  countStock,
  productKey,
  type StockCounts,
} from '../../../supabase/functions/_shared/stockLevels';

/** One `medications` row is one batch. A product is all batches with the same name, strength and form. */
export type StockProduct = Product<Medication>;

export const today = () => format(new Date(), 'yyyy-MM-dd');

export const stockProducts = (medications: readonly Medication[]) =>
  productsOf(medications, today());

export const isExpired = (batch: Pick<Medication, 'expiry_date'>) => isOutOfDate(batch, today());
export const isExpiring = (batch: Pick<Medication, 'expiry_date'>) =>
  isExpiringSoon(batch, today());

export type StockFilter = 'all' | 'order' | 'expiring' | 'expired';

export const STOCK_FILTERS: Record<StockFilter, (product: StockProduct) => boolean> = {
  all: () => true,
  order: (product) => product.level !== 'ok',
  expiring: (product) => product.expiring > 0,
  expired: (product) => product.expired > 0,
};

export const isStockFilter = (value: string | null): value is StockFilter =>
  !!value && value in STOCK_FILTERS;

const need = ({ level, expired, expiring }: StockProduct) =>
  level === 'out' ? 0 : level === 'low' ? 1 : expired > 0 ? 2 : expiring > 0 ? 3 : 4;

/** What runs out or goes out of date first comes first. The rest keep the order they arrived in. */
export const sortByNeed = (products: readonly StockProduct[]) =>
  [...products].sort((a, b) => need(a) - need(b));

type Named = Pick<Medication, 'name' | 'strength'>;

/** "Metformin 500 mg". The strength is left out when the name has it already. */
export const medicineName = ({ name, strength }: Named) =>
  strength && !name.toLowerCase().includes(strength.toLowerCase()) ? `${name} ${strength}` : name;

/** "1 tablet", "40 tablets", "250 ml". */
export const amount = (quantity: number, unit: string | null | undefined) =>
  `${quantity.toLocaleString('en-IN')} ${
    quantity === 1 && unit && unit.length > 2 ? unit.replace(/s$/, '') : (unit ?? 'units')
  }`;

export const priceText = (price: number | null) =>
  price == null ? 'Not set' : formatCurrency(price);

export const dateText = (date: string) => format(parseISO(date.slice(0, 10)), 'd MMM yyyy');

/**
 * The date on a pack: "08/2027" means the last day of that month. Also reads "08/27",
 * "31/08/2027" and "2027-08-31". `null` when it is not a date.
 */
export function parseExpiry(text: string): string | null {
  const parts = text.trim().split(/[\s/.-]+/);
  if (!parts.every((part) => /^\d+$/.test(part))) return null;
  const isYearFirst = parts[0].length === 4;
  const [year, month, day] = isYearFirst ? parts : [...parts].reverse();
  if (parts.length < 2 || parts.length > 3 || !/^(\d{2}|\d{4})$/.test(year)) return null;
  const fullYear = year.length === 2 ? `20${year}` : year;
  const start = parseISO(`${fullYear}-${month.padStart(2, '0')}-${(day ?? '1').padStart(2, '0')}`);
  if (!isValid(start)) return null;
  return format(day ? start : endOfMonth(start), 'yyyy-MM-dd');
}

/** "12" is 12. Anything that is not a whole number is `null`. */
export const wholeNumber = (text: string) => (/^\d{1,7}$/.test(text.trim()) ? Number(text) : null);

/** What a person types from a pack. */
export interface PackText {
  batch: string;
  expiry: string;
  hasNoExpiry: boolean;
}

export const EMPTY_PACK: PackText = { batch: '', expiry: '', hasNoExpiry: false };

export interface PackProblems {
  batch?: string;
  expiry?: string;
}

/** The batch and date on a pack, or what is still wrong with them. */
export function readPack(
  { batch, expiry, hasNoExpiry }: PackText,
  mayBeOutOfDate = false
): { batch: string | null; expiry: string | null; problems: PackProblems } {
  const problems: PackProblems = {};
  const date = hasNoExpiry ? null : parseExpiry(expiry);
  if (!hasNoExpiry) {
    if (!batch.trim()) problems.batch = 'Enter the batch number';
    if (!date) problems.expiry = 'Enter month and year as on the pack, for example 08/2027';
    else if (!mayBeOutOfDate && isExpired({ expiry_date: date }))
      problems.expiry = 'This batch is out of date. Do not put it in stock.';
  }
  return { batch: batch.trim() || null, expiry: date, problems };
}
