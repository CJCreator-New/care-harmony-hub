import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';

import { formatDate } from '@/lib/format';

/** Two days on the hospital's calendar, `yyyy-MM-dd`. Both are included. */
export interface Period {
  from: string;
  to: string;
}

export type PeriodKey = 'today' | '7-days' | 'month' | 'last-month' | 'year' | 'other';

export const PERIODS: readonly { value: PeriodKey; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7-days', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'year', label: 'This financial year' },
  { value: 'other', label: 'Other dates' },
];
const DEFAULT_PERIOD: PeriodKey = '7-days';

export const LONGEST_DAYS = 366;

const dayKey = (date: Date): string => format(date, 'yyyy-MM-dd');

export const daysIn = ({ from, to }: Period): number =>
  differenceInCalendarDays(parseISO(to), parseISO(from)) + 1;

/** "28 Dec 2026", or "22 Dec 2026 to 28 Dec 2026". */
export function periodLabel({ from, to }: Period): string {
  const [first, last] = [from, to].map((day) => formatDate(day, { dateStyle: 'medium' }));
  return from === to ? first : `${first} to ${last}`;
}

/** "the day before", or "the 7 days before". */
export const beforeLabel = (period: Period): string =>
  daysIn(period) === 1 ? 'the day before' : `the ${daysIn(period)} days before`;

function periodOf(key: Exclude<PeriodKey, 'other'>, now: Date): Period {
  const to = dayKey(now);
  switch (key) {
    case 'today':
      return { from: to, to };
    case '7-days':
      return { from: dayKey(subDays(now, 6)), to };
    case 'month':
      return { from: dayKey(startOfMonth(now)), to };
    case 'last-month': {
      const last = subMonths(now, 1);
      return { from: dayKey(startOfMonth(last)), to: dayKey(endOfMonth(last)) };
    }
    case 'year': {
      // In India the year for accounts starts on 1 April.
      const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      return { from: `${year}-04-01`, to };
    }
  }
}

/** Why these two days cannot be shown, or nothing. */
export function periodProblem({ from, to }: Period, now = new Date()): string | undefined {
  if (!isValid(parseISO(from)) || !isValid(parseISO(to))) return 'Choose both days';
  if (from > to) return 'The first day must come before the last day';
  if (to > dayKey(now)) return 'The last day cannot be after today';
  if (daysIn({ from, to }) > LONGEST_DAYS) return 'Choose a year or less';
  return undefined;
}

/** The dates in the address of the page. Anything that cannot be read becomes the last 7 days. */
export function readPeriod(
  params: URLSearchParams,
  now = new Date()
): { key: PeriodKey; period: Period } {
  const chosen = { from: params.get('start') ?? '', to: params.get('end') ?? '' };
  if (!periodProblem(chosen, now)) return { key: 'other', period: chosen };

  const named = PERIODS.find(({ value }) => value !== 'other' && value === params.get('period'));
  const key = (named?.value ?? DEFAULT_PERIOD) as Exclude<PeriodKey, 'other'>;
  return { key, period: periodOf(key, now) };
}

/** The same number of days, just before. */
export function daysBefore(period: Period): Period {
  const start = parseISO(period.from);
  return { from: dayKey(subDays(start, daysIn(period))), to: dayKey(subDays(start, 1)) };
}

/** From the first moment of the period up to, not including, the first moment after it. */
export const momentsOf = ({ from, to }: Period): { start: string; end: string } => ({
  start: parseISO(from).toISOString(),
  end: addDays(parseISO(to), 1).toISOString(),
});

/** The local day of a moment: 01:00 in India belongs to that day, not to the day before in UTC. */
export const dayOf = (moment: string): string => dayKey(new Date(moment));

export const holds = ({ from, to }: Period, day: string): boolean => day >= from && day <= to;

export interface Bucket extends Period {
  label: string;
}

/** Days for up to a month, weeks for up to a quarter, months above that. */
export function bucketsOf(period: Period): { unit: 'Day' | 'Week from' | 'Month'; list: Bucket[] } {
  const length = daysIn(period);
  const unit = length <= 31 ? 'Day' : length <= 92 ? 'Week from' : 'Month';
  const list: Bucket[] = [];
  for (let start = parseISO(period.from); dayKey(start) <= period.to;) {
    const next =
      unit === 'Day'
        ? addDays(start, 1)
        : unit === 'Month'
          ? addMonths(startOfMonth(start), 1)
          : addDays(startOfWeek(start, { weekStartsOn: 1 }), 7);
    const end = dayKey(subDays(next, 1));
    list.push({
      from: dayKey(start),
      to: end < period.to ? end : period.to,
      label: format(start, unit === 'Month' ? 'MMM yyyy' : 'd MMM'),
    });
    start = next;
  }
  return { unit, list };
}
