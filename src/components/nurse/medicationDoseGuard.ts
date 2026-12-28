/**
 * Double-administration guard for the nurse medicine list (audit CLIN-13).
 *
 * The database keeps orders and given doses, but no list of planned doses. These rules work out
 * the next due time from the prescribed frequency and the doses already given, and block a second
 * dose until then.
 */

import { getDosesPerDay, parseDosesPerDay } from '@/modules/order-safety';

const HOURS_PER_DAY = 24;
const HOUR_MS = 60 * 60 * 1000;

/** "administered" and "withheld" are how older versions of this page wrote "given" and "held". */
const GIVEN_STATUSES = new Set(['administered', 'given']);
const NOT_GIVEN_STATUSES = new Set(['held', 'withheld', 'refused', 'not_given']);

export const isGivenStatus = (status: string | null | undefined) =>
  !!status && GIVEN_STATUSES.has(status);
export const isNotGivenStatus = (status: string | null | undefined) =>
  !!status && NOT_GIVEN_STATUSES.has(status);

interface Directions {
  frequency?: string | null;
  instructions?: string | null;
}

/** PRN, SOS or "when needed": given on request, never "due". */
export function isAsNeeded({ frequency, instructions }: Directions): boolean {
  return /\bp\.?r\.?n\b|\bs\.?o\.?s\b|\b(?:as|when|if|whenever)\s+(?:needed|required|necessary)\b/i.test(
    `${frequency ?? ''} ; ${instructions ?? ''}`
  );
}

/** "q6h", "every 4-6 hours". The shorter end of a range, as the doctor allowed it. */
function hoursApart(text: string): number | null {
  const match = text.match(/\b(?:q|every)\s*(\d+)(?:\s*(?:-|–|to)\s*\d+)?\s*h/);
  return match && Number(match[1]) > 0 ? Number(match[1]) : null;
}

/** Frequencies longer than a day. Read as "daily", a weekly medicine would be given seven times. */
function daysApart(text: string): number | null {
  if (/\balternate\s+days?\b|\bevery\s+other\s+day\b|\b(?:eod|qod)\b/.test(text)) return 2;
  const days = text.match(/\bevery\s+(\d+)\s*days?\b/);
  if (days) return Number(days[1]) || null;
  const weeks = text.match(/\bevery\s+(\d+)\s*weeks?\b/);
  if (weeks) return Number(weeks[1]) * 7 || null;
  if (/\bfortnight|\bbi-?weekly\b/.test(text)) return 14;
  if (/\bmonth/.test(text)) return 28;
  if (/\bweek|\bqwk?\b/.test(text)) {
    if (/\b(?:thrice|three|3)\b/.test(text)) return 2;
    if (/\b(?:twice|two|2)\b/.test(text)) return 3;
    return 7;
  }
  return null;
}

/**
 * Hours between doses for a prescribed frequency. A frequency that cannot be read is treated as
 * once daily, so it cannot prompt an early second dose. `Infinity` is a single dose.
 */
export function doseIntervalHours(frequency: string | null | undefined): number {
  const text = (frequency ?? '')
    .toLowerCase()
    // "Once a day for 1 week" says how long the course lasts, not how often a dose is due.
    .replace(/\b(?:for|x)\s*(?:a|one|\d+)\s*(?:days?|weeks?|months?)\b/g, ' ');
  if (/\bstat\b|\bsingle\s+dose\b|\bone[- ]time\b|\bonce\s+only\b|\bone\s+dose\b/.test(text))
    return Infinity;
  const days = daysApart(text);
  if (days) return days * HOURS_PER_DAY;
  const times = text.match(/\b(\d+)\s*times\s*(?:a|per|every)?\s*(?:day|daily)\b/);
  const perDay = Number(times?.[1]) || parseDosesPerDay(text) || getDosesPerDay(text, 0);
  return perDay > 0 ? HOURS_PER_DAY / perDay : HOURS_PER_DAY;
}

export interface AdministrationRecordLike {
  readonly prescription_id?: string | null;
  readonly prescription_item_id?: string | null;
  readonly medication_name?: string | null;
  readonly status?: string | null;
  readonly administered_at?: string | null;
}

export interface DoseBlock {
  readonly blocked: boolean;
  readonly lastGivenAt: Date | null;
  /** Null when nothing was given yet, when the order was for one dose, and for as-needed orders. */
  readonly nextDueAt: Date | null;
  /** The nearest given dose inside the interval, before or after `now`. Null when not blocked. */
  readonly tooCloseTo: Date | null;
}

export interface OrderLineLike {
  readonly prescriptionId: string;
  readonly prescriptionItemId?: string | null;
  readonly medicationName: string;
}

const sameDrug = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * Whether a record belongs to this line of the prescription. The line id decides when the record
 * has one: a morning and a night insulin on one prescription are two lines. Without it, the same
 * drug on the same prescription counts.
 */
export function isForLine(record: AdministrationRecordLike, line: OrderLineLike): boolean {
  if (record.prescription_item_id && line.prescriptionItemId)
    return record.prescription_item_id === line.prescriptionItemId;
  return (
    record.prescription_id === line.prescriptionId &&
    sameDrug(record.medication_name, line.medicationName)
  );
}

function timesGiven<T extends AdministrationRecordLike>(
  records: readonly T[],
  matches: (record: T) => boolean
): Date[] {
  return records
    .filter((record) => isGivenStatus(record.status) && record.administered_at && matches(record))
    .map((record) => new Date(record.administered_at!))
    .filter((time) => !Number.isNaN(time.getTime()))
    .sort((a, b) => b.getTime() - a.getTime());
}

const apart = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime());

/**
 * Whether a line may be given at `now`. For a dose that is written down later, `now` is the time it
 * was given. It is blocked while any given dose of the line is nearer than the interval: one before
 * it, and one after it that somebody else has recorded in the meantime.
 */
export function administrationBlock(
  params: OrderLineLike & {
    administrations: readonly AdministrationRecordLike[];
    frequency: string | null | undefined;
    instructions?: string | null;
    now: Date;
  }
): DoseBlock {
  const given = timesGiven(params.administrations, (record) => isForLine(record, params));
  const lastGivenAt = given[0] ?? null;
  const free = { blocked: false, lastGivenAt, nextDueAt: null, tooCloseTo: null };
  if (!lastGivenAt) return free;

  // An as-needed order has a shortest interval only when the doctor wrote one: "q6h PRN".
  const hours = isAsNeeded(params)
    ? hoursApart(`${params.frequency ?? ''} ; ${params.instructions ?? ''}`.toLowerCase())
    : doseIntervalHours(params.frequency);
  if (hours === null) return free;

  const interval = hours * HOUR_MS;
  const tooCloseTo =
    given
      .filter((time) => apart(time, params.now) < interval)
      .sort((a, b) => apart(a, params.now) - apart(b, params.now))[0] ?? null;
  return {
    blocked: !!tooCloseTo,
    lastGivenAt,
    nextDueAt: hours === Infinity ? null : new Date(lastGivenAt.getTime() + interval),
    tooCloseTo,
  };
}

/** The last time, within 24 hours of `now`, that this patient had the same medicine from another order or line. */
export function givenOnAnotherOrder(
  params: OrderLineLike & { administrations: readonly AdministrationRecordLike[]; now: Date }
): Date | null {
  const given = timesGiven(
    params.administrations,
    (record) =>
      sameDrug(record.medication_name, params.medicationName) && !isForLine(record, params)
  );
  return given.find((time) => apart(time, params.now) < HOURS_PER_DAY * HOUR_MS) ?? null;
}

/** How far back a dose can still be written down. */
export const MAX_HOURS_BACK = 12;

/** Not in the future, and at most `MAX_HOURS_BACK` ago. Clocks show minutes, so minutes count. */
export function isInLastHours(time: Date, now: Date): boolean {
  const minutesBack = (now.getTime() - (now.getTime() % 60_000) - time.getTime()) / 60_000;
  return time <= now && minutesBack <= MAX_HOURS_BACK * 60;
}

/**
 * The moment that "22:30" means to a nurse writing it down now: today, or yesterday when that time
 * has not come yet. Null when it is empty, in the future, or too long ago.
 */
export function timeInLastHours(clock: string, now: Date): Date | null {
  const match = clock.match(/^([01]\d|2[0-3]):([0-5]\d)/);
  if (!match) return null;
  const time = new Date(now);
  time.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (time > now) time.setDate(time.getDate() - 1);
  return isInLastHours(time, now) ? time : null;
}

/** True when two instants fall on the same calendar day in the user's local time zone. */
export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
