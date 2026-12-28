import { paidOn, type Invoice, type Payment } from '@/hooks/useBilling';
import type { Tables } from '@/integrations/supabase/types';
import { methodLabel, toMoney } from '@/lib/clinical/billingMath';
import { bucketsOf, dayOf, daysBefore, holds, type Period } from './period';

const sum = (amounts: number[]): number => toMoney(amounts.reduce((total, one) => total + one, 0));

// ── Money ─────────────────────────────────────────────────────────────────────

export type PaymentRow = Pick<Tables<'payments'>, 'amount' | 'payment_method' | 'payment_date'>;
export type InvoiceRow = Pick<
  Tables<'invoices'>,
  'total' | 'paid_amount' | 'created_at' | 'status'
> & { payments: Pick<Payment, 'amount'>[] };

const paidWith = (paid_amount: number, payments: InvoiceRow['payments']): number =>
  paidOn({ paid_amount, payments } as Pick<Invoice, 'paid_amount' | 'payments'>);

/**
 * Billed: invoices by the day they were made, without the cancelled ones. Collected: payments by
 * the day they were taken. An invoice's `paid_amount` has no date, so it is not used for that.
 */
export function moneyReport(payments: PaymentRow[], invoices: InvoiceRow[], period: Period) {
  const earlier = daysBefore(period);
  const taken = payments.map((payment) => ({
    day: dayOf(payment.payment_date),
    amount: Number(payment.amount),
    method: methodLabel(payment.payment_method),
  }));
  const bills = invoices
    .filter(({ status }) => status !== 'cancelled')
    .map((invoice) => ({
      day: dayOf(invoice.created_at),
      amount: Number(invoice.total),
      // Marked as paid, with no payment that says when or how.
      undated: toMoney(
        paidWith(invoice.paid_amount, invoice.payments) - paidWith(0, invoice.payments)
      ),
    }));
  const within = <Row extends { day: string }>(rows: Row[], days: Period) =>
    rows.filter(({ day }) => holds(days, day));
  const total = (rows: { amount: number }[]) => sum(rows.map(({ amount }) => amount));

  const now = { taken: within(taken, period), bills: within(bills, period) };
  const before = { taken: within(taken, earlier), bills: within(bills, earlier) };
  const { unit, list } = bucketsOf(period);

  return {
    billed: total(now.bills),
    collected: total(now.taken),
    /** Nothing when the app holds no record for those days: that is not the same as ₹0. */
    billedBefore: before.bills.length ? total(before.bills) : undefined,
    collectedBefore: before.taken.length ? total(before.taken) : undefined,
    undated: sum(now.bills.map(({ undated }) => undated)),
    methods: [...new Set(now.taken.map(({ method }) => method))]
      .map((method) => {
        const rows = now.taken.filter((payment) => payment.method === method);
        return { method, payments: rows.length, amount: total(rows) };
      })
      .sort((a, b) => b.amount - a.amount),
    unit,
    buckets: list.map((bucket) => ({
      label: bucket.label,
      billed: total(within(now.bills, bucket)),
      collected: total(within(now.taken, bucket)),
    })),
    isEmpty: now.taken.length + now.bills.length === 0,
  };
}

// ── Booked visits ─────────────────────────────────────────────────────────────

export type BookingRow = Pick<Tables<'appointments'>, 'scheduled_date' | 'status'>;

export function bookingReport(bookings: BookingRow[], period: Period) {
  const { unit, list } = bucketsOf(period);
  const count = (days: Period) => {
    const rows = bookings.filter(({ scheduled_date }) => holds(days, scheduled_date));
    const having = (status: string) => rows.filter((row) => row.status === status).length;
    const seen = having('completed');
    const didNotCome = having('no_show');
    const cancelled = having('cancelled');
    return {
      booked: rows.length,
      seen,
      didNotCome,
      cancelled,
      open: rows.length - seen - didNotCome - cancelled,
    };
  };
  return {
    ...count(period),
    unit,
    buckets: list.map((bucket) => ({ label: bucket.label, ...count(bucket) })),
  };
}

// ── Waiting ───────────────────────────────────────────────────────────────────

export type ArrivalRow = Pick<Tables<'patient_queue'>, 'check_in_time' | 'service_start_time'>;

/** The middle value: a visit that somebody forgot to close does not move it. */
export function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** From check-in until the visit starts, by the hour in which the patient arrived. */
export function waitReport(arrivals: ArrivalRow[], period: Period) {
  const rows = arrivals
    .filter(({ check_in_time }) => holds(period, dayOf(check_in_time)))
    .map(({ check_in_time, service_start_time }) => {
      const arrived = new Date(check_in_time);
      const wait = service_start_time
        ? (new Date(service_start_time).getTime() - arrived.getTime()) / 60_000
        : -1;
      // A start before the arrival is a wrong record, not a short wait.
      return { hour: arrived.getHours(), wait: wait >= 0 ? wait : undefined };
    });
  const waits = (of: typeof rows) => of.flatMap(({ wait }) => (wait === undefined ? [] : [wait]));
  const middle = (of: typeof rows) => {
    const minutes = median(waits(of));
    return minutes === undefined ? undefined : Math.round(minutes);
  };

  const hours = rows.map(({ hour }) => hour);
  const first = Math.min(...hours);
  const count = rows.length ? Math.max(...hours) - first + 1 : 0;
  return {
    arrivals: rows.length,
    withoutStart: rows.length - waits(rows).length,
    median: middle(rows),
    hours: Array.from({ length: count }, (_, index) => {
      const inHour = rows.filter(({ hour }) => hour === first + index);
      return {
        label: `${String(first + index).padStart(2, '0')}:00`,
        arrivals: inHour.length,
        median: middle(inHour),
      };
    }),
  };
}

// ── Work recorded per person ──────────────────────────────────────────────────

export interface Person {
  id: string;
  user_id: string;
  name: string;
  roles: string[];
  isActive: boolean;
}

/** Who did each piece of work. `undefined`: that list could not be read. */
export type WorkDone = Record<string, (string | null)[] | undefined>;

export const NOT_LINKED = 'Not linked to anybody on the staff list';

/**
 * One row per person who has the role or did the work, by name. Every record is counted: one that
 * names nobody, or somebody who is not on the list, has a row of its own.
 */
export function workRows(people: Person[], role: string, kinds: string[], done: WorkDone) {
  // Some tables name people by profile id, others by sign-in id.
  const known = new Map(people.flatMap((one) => [one.id, one.user_id].map((id) => [id, one.id])));
  const counts = kinds.map((kind) => {
    const count = new Map<string, number>();
    for (const name of done[kind] ?? []) {
      const id = known.get(name ?? '') ?? NOT_LINKED;
      count.set(id, (count.get(id) ?? 0) + 1);
    }
    return done[kind] && count;
  });
  const did = (id: string) => counts.map((count) => count && (count.get(id) ?? 0));

  const rows = [...people]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((one) => ({ one, counts: did(one.id) }))
    .filter(({ one, counts: own }) =>
      own.some(Boolean) ? true : one.isActive && one.roles.includes(role)
    )
    .map(({ one, counts: own }) => ({ name: one.name, counts: own }));
  const unlinked = did(NOT_LINKED);
  return unlinked.some(Boolean) ? [...rows, { name: NOT_LINKED, counts: unlinked }] : rows;
}
