import { countStock, productsOf, type StockRow } from '../_shared/stockLevels.ts';

/** Opens the list of what has to be ordered. It also marks a notice as one of ours. */
export const ORDER_LIST = '/inventory?show=order';

type Answer<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

export interface StockCheck {
  hospitalId: string;
  /** `yyyy-MM-dd` at the hospital. */
  today: string;
  readMedications: (from: number, to: number) => Answer<StockRow>;
  // deno-lint-ignore no-explicit-any
  db: { from: (table: string) => any };
}

export interface StockCheckResult {
  outOfStock: number;
  lowStock: number;
  expired: number;
  /** People who have a new notice. */
  told: number;
  /** People who have not read an earlier notice yet, and get no second one. */
  alreadyTold: number;
}

const PAGE = 1000;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Counts the stock as the inventory page does, and leaves pharmacists and administrators a notice. */
export async function checkLowStock(check: StockCheck): Promise<StockCheckResult> {
  const rows: StockRow[] = [];
  for (;;) {
    const { data, error } = await check.readMedications(rows.length, rows.length + PAGE - 1);
    if (error || !data) throw error ?? new Error('no medications');
    rows.push(...data);
    if (data.length < PAGE) break;
  }

  const counts = countStock(productsOf(rows, check.today));
  const result: StockCheckResult = {
    outOfStock: counts.out,
    lowStock: counts.low,
    expired: counts.expired,
    told: 0,
    alreadyTold: 0,
  };
  if (counts.out + counts.low + counts.expired === 0) return result;

  const roles = await check.db
    .from('user_roles')
    .select('user_id')
    .eq('hospital_id', check.hospitalId)
    .in('role', ['pharmacist', 'admin']);
  if (roles.error) throw roles.error;
  const people = await check.db
    .from('profiles')
    .select('user_id')
    .eq('hospital_id', check.hospitalId)
    .in('user_id', [...new Set(roles.data.map((row: { user_id: string }) => row.user_id))]);
  if (people.error) throw people.error;
  const unread = await check.db
    .from('notifications')
    .select('recipient_id')
    .eq('hospital_id', check.hospitalId)
    .eq('action_url', ORDER_LIST)
    .eq('is_read', false);
  if (unread.error) throw unread.error;

  const waiting = new Set(unread.data.map((row: { recipient_id: string }) => row.recipient_id));
  const staff: string[] = people.data.map((row: { user_id: string }) => row.user_id);
  const toTell = staff.filter((userId) => !waiting.has(userId));
  result.alreadyTold = staff.length - toTell.length;
  if (toTell.length === 0) return result;

  const parts = [
    counts.out && `${plural(counts.out, 'medicine is', 'medicines are')} out of stock`,
    counts.low && `${plural(counts.low, 'is', 'are')} low`,
    counts.expired && `${plural(counts.expired, 'has', 'have')} batches that are out of date`,
  ].filter(Boolean);
  const { data: saved, error } = await check.db
    .from('notifications')
    .insert(
      toTell.map((userId) => ({
        hospital_id: check.hospitalId,
        recipient_id: userId,
        type: 'alert',
        category: 'administrative',
        priority: counts.out > 0 ? 'high' : 'normal',
        title: 'Stock needs attention',
        message: `${parts.join(', ')}.`,
        action_url: ORDER_LIST,
      }))
    )
    .select('id');
  if (error) throw error;
  result.told = saved.length;
  return result;
}
