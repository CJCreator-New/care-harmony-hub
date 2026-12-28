import type { Medication } from '@/lib/hooks/pharmacy';

export type StockFilter = 'all' | 'low' | 'out' | 'expiring';

const EXPIRY_NOTICE_MS = 30 * 24 * 60 * 60 * 1000;

export const isOut = (med: Medication) => med.current_stock === 0;
export const isLow = (med: Medication) => med.current_stock <= med.minimum_stock;
export const isExpired = (med: Medication) =>
  !!med.expiry_date && new Date(med.expiry_date).getTime() < Date.now();
export const isExpiring = (med: Medication) =>
  !!med.expiry_date && new Date(med.expiry_date).getTime() <= Date.now() + EXPIRY_NOTICE_MS;

export const STOCK_FILTERS: Record<StockFilter, (med: Medication) => boolean> = {
  all: () => true,
  low: isLow,
  out: isOut,
  expiring: isExpiring,
};

const need = (med: Medication) =>
  isOut(med) ? 0 : isExpired(med) ? 1 : isLow(med) ? 2 : isExpiring(med) ? 3 : 4;

/** What runs out or expires first comes first. The rest keep the order they arrived in, by name. */
export const sortByNeed = (medications: readonly Medication[]) =>
  [...medications].sort((a, b) => need(a) - need(b));
