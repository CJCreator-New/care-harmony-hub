import { describe, expect, it } from 'vitest';

import {
  bucketsOf,
  daysBefore,
  daysIn,
  momentsOf,
  periodProblem,
  readPeriod,
} from '@/components/reports/period';
import {
  bookingReport,
  median,
  moneyReport,
  NOT_LINKED,
  waitReport,
  workRows,
  type InvoiceRow,
} from '@/components/reports/reportMath';
import { csvRows, shownRows, type ReportTable } from '@/components/reports/reportTable';
import { toCsv } from '@/utils/csv';

const NOW = new Date(2026, 2, 17, 10, 0);
const read = (address: string) => readPeriod(new URLSearchParams(address), NOW);
/** A moment on the hospital's clock. */
const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00`).toISOString();

describe('the days of a report', () => {
  it('starts with the last 7 days, today included', () => {
    expect(read('')).toEqual({
      key: '7-days',
      period: { from: '2026-03-11', to: '2026-03-17' },
    });
  });

  it.each([
    ['today', '2026-03-17', '2026-03-17'],
    ['month', '2026-03-01', '2026-03-17'],
    ['last-month', '2026-02-01', '2026-02-28'],
    ['year', '2025-04-01', '2026-03-17'],
  ])('knows "%s"', (key, from, to) => {
    expect(read(`period=${key}`)).toEqual({ key, period: { from, to } });
  });

  it('starts a new financial year on 1 April', () => {
    const { period } = readPeriod(new URLSearchParams('period=year'), new Date(2026, 3, 1));
    expect(period).toEqual({ from: '2026-04-01', to: '2026-04-01' });
  });

  it('takes other days from the address, and the default when they make no sense', () => {
    expect(read('start=2026-01-05&end=2026-01-09')).toEqual({
      key: 'other',
      period: { from: '2026-01-05', to: '2026-01-09' },
    });
    for (const wrong of ['start=x&end=y', 'start=2026-01-09&end=2026-01-05', 'period=other'])
      expect(read(wrong).key).toBe('7-days');
  });

  it('says what is wrong with two days', () => {
    const problem = (from: string, to: string) => periodProblem({ from, to }, NOW);
    expect(problem('', '2026-03-01')).toBe('Choose both days');
    expect(problem('2026-03-02', '2026-03-01')).toMatch(/must come before/);
    expect(problem('2026-03-02', '2026-03-18')).toMatch(/after today/);
    expect(problem('2024-01-01', '2026-01-01')).toMatch(/a year or less/);
    expect(problem('2026-03-17', '2026-03-17')).toBeUndefined();
  });

  it('compares with as many days before', () => {
    const before = daysBefore({ from: '2026-03-11', to: '2026-03-17' });
    expect(before).toEqual({ from: '2026-03-04', to: '2026-03-10' });
    expect(daysIn(before)).toBe(7);
  });

  it('covers the whole last day', () => {
    expect(momentsOf({ from: '2026-03-17', to: '2026-03-17' })).toEqual({
      start: at('2026-03-17', '00:00'),
      end: at('2026-03-18', '00:00'),
    });
  });

  it.each([
    ['2026-03-01', '2026-03-31', 'Day', 31],
    ['2026-01-07', '2026-03-17', 'Week from', 11],
    ['2025-04-01', '2026-03-17', 'Month', 12],
  ])('puts every day of %s to %s in exactly one part', (from, to, unit, count) => {
    const { unit: shown, list } = bucketsOf({ from, to });
    expect(shown).toBe(unit);
    expect(list).toHaveLength(count);
    expect(list[0].from).toBe(from);
    expect(list.at(-1)!.to).toBe(to);
    expect(list.reduce((days, part) => days + daysIn(part), 0)).toBe(daysIn({ from, to }));
  });
});

describe('money', () => {
  const period = { from: '2026-03-16', to: '2026-03-17' };
  const invoice = (row: Partial<InvoiceRow>): InvoiceRow => ({
    total: 1000,
    paid_amount: 0,
    status: 'pending',
    created_at: at('2026-03-17'),
    payments: [],
    ...row,
  });
  const payment = (amount: number, payment_method: string, day: string, time?: string) => ({
    amount,
    payment_method,
    payment_date: at(day, time),
  });

  it('counts payments on the day they were taken, not on the day of the bill', () => {
    const report = moneyReport(
      [
        payment(500, 'cash', '2026-03-16'),
        payment(250.5, 'upi', '2026-03-17', '00:30'),
        payment(249.5, 'upi', '2026-03-17', '23:30'),
        payment(900, 'cash', '2026-03-15'),
      ],
      [
        invoice({ total: 1500 }),
        invoice({ status: 'cancelled', total: 9999 }),
        invoice({ created_at: at('2026-03-14'), total: 300 }),
      ],
      period
    );
    expect(report).toMatchObject({
      collected: 1000,
      billed: 1500,
      collectedBefore: 900,
      billedBefore: 300,
      buckets: [
        { label: '16 Mar', billed: 0, collected: 500 },
        { label: '17 Mar', billed: 1500, collected: 500 },
      ],
    });
    expect(report.methods).toEqual([
      { method: 'Cash', payments: 1, amount: 500 },
      { method: 'UPI', payments: 2, amount: 500 },
    ]);
  });

  it('says so when a bill is marked as paid and no payment was recorded', () => {
    const report = moneyReport(
      [],
      [invoice({ paid_amount: 1000 }), invoice({ paid_amount: 600, payments: [{ amount: 600 }] })],
      period
    );
    expect(report.undated).toBe(1000);
    expect(report.collected).toBe(0);
  });

  it('has nothing to compare with when nothing was recorded before', () => {
    const report = moneyReport([], [invoice({})], period);
    expect(report.billedBefore).toBeUndefined();
    expect(report.collectedBefore).toBeUndefined();
  });
});

describe('visits', () => {
  const period = { from: '2026-03-16', to: '2026-03-17' };

  it('gives every booked visit exactly one outcome', () => {
    const statuses = [
      'completed',
      'no_show',
      'cancelled',
      'scheduled',
      'pending_confirmation',
      'checked_in',
      'in_progress',
    ] as const;
    const report = bookingReport(
      statuses.map((status) => ({ status, scheduled_date: '2026-03-17' })),
      period
    );
    expect(report).toMatchObject({ booked: 7, seen: 1, didNotCome: 1, cancelled: 1, open: 4 });
    expect(report.buckets.map(({ booked }) => booked)).toEqual([0, 7]);
  });

  it('takes the middle wait, and leaves out arrivals without a start time', () => {
    const arrival = (time: string, start: string | null) => ({
      check_in_time: at('2026-03-17', time),
      service_start_time: start && at('2026-03-17', start),
    });
    const report = waitReport(
      [
        arrival('09:00', '09:10'),
        arrival('09:30', '09:50'),
        arrival('09:40', '17:40'),
        arrival('11:00', null),
        arrival('11:30', '11:00'),
      ],
      period
    );
    expect(report).toMatchObject({ arrivals: 5, withoutStart: 2, median: 20 });
    expect(report.hours).toEqual([
      { label: '09:00', arrivals: 3, median: 20 },
      { label: '10:00', arrivals: 0, median: undefined },
      { label: '11:00', arrivals: 2, median: undefined },
    ]);
  });

  it('has no wait, not 0, when nobody arrived', () => {
    expect(waitReport([], period)).toEqual({
      arrivals: 0,
      withoutStart: 0,
      median: undefined,
      hours: [],
    });
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
});

describe('work recorded per person', () => {
  const person = (id: string, name: string, role: string, isActive = true) => ({
    id,
    user_id: `${id}-login`,
    name,
    roles: [role],
    isActive,
  });
  const people = [
    person('b', 'Meena Iyer', 'nurse'),
    person('a', 'Anand Rao', 'nurse'),
    person('d', 'Dr Das', 'doctor'),
    person('l', 'Left Long Ago', 'nurse', false),
    person('x', 'Left Last Week', 'nurse', false),
  ];

  it('lists people by name, whatever their numbers, and finds them by either id', () => {
    const rows = workRows(people, 'nurse', ['Doses given', 'Vital signs recorded'], {
      'Doses given': ['b', 'b-login', 'b', 'd', 'x'],
      'Vital signs recorded': ['a'],
    });
    expect(rows).toEqual([
      { name: 'Anand Rao', counts: [0, 1] },
      { name: 'Dr Das', counts: [1, 0] },
      { name: 'Left Last Week', counts: [1, 0] },
      { name: 'Meena Iyer', counts: [3, 0] },
    ]);
  });

  it('keeps records that name nobody, or somebody who is not on the list', () => {
    const rows = workRows(people, 'nurse', ['Doses given'], { 'Doses given': [null, 'gone'] });
    expect(rows.at(-1)).toEqual({ name: NOT_LINKED, counts: [2] });
  });

  it('has no number, not 0, for a list that could not be read', () => {
    const rows = workRows(people, 'nurse', ['Doses given', 'Vital signs recorded'], {
      'Doses given': undefined,
      'Vital signs recorded': ['a'],
    });
    expect(rows).toEqual([
      { name: 'Anand Rao', counts: [undefined, 1] },
      { name: 'Meena Iyer', counts: [undefined, 0] },
    ]);
  });
});

describe('the table on the screen and in the file', () => {
  const table: ReportTable = {
    title: 'How it was paid',
    columns: [
      { label: 'Method' },
      { label: 'Amount', money: true },
      { label: 'Wait', unit: 'min' },
    ],
    rows: [
      ['UPI', 1234567.5, 12],
      ['=HYPERLINK("x")', undefined, null],
    ],
  };

  it('shows ₹ with Indian grouping, and says what is missing', () => {
    expect(shownRows(table)).toEqual([
      ['UPI', '₹12,34,567.50', '12 min'],
      ['=HYPERLINK("x")', 'Not loaded', 'Not recorded'],
    ]);
  });

  it('writes plain numbers, and no formulas', () => {
    expect(toCsv(csvRows(['Test Hospital'], [table])).split('\r\n')).toEqual([
      '"Test Hospital"',
      '',
      '"How it was paid"',
      '"Method","Amount (₹)","Wait (min)"',
      '"UPI","1234567.5","12"',
      `"'=HYPERLINK(""x"")","Not loaded","Not recorded"`,
    ]);
  });
});
