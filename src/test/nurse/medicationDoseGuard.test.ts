import { describe, expect, it } from 'vitest';
import {
  administrationBlock,
  doseIntervalHours,
  givenOnAnotherOrder,
  isAsNeeded,
  isSameLocalDay,
  timeInLastHours,
} from '@/components/nurse/medicationDoseGuard';

const HOUR = 60 * 60 * 1000;
const now = new Date('2026-11-05T12:00:00Z');
const given = (hoursAgo: number, extra: Record<string, unknown> = {}) => ({
  prescription_id: 'rx-1',
  medication_name: 'Insulin Lispro',
  status: 'administered',
  administered_at: new Date(now.getTime() - hoursAgo * HOUR).toISOString(),
  ...extra,
});

describe('dose interval from the prescribed frequency (CLIN-13)', () => {
  it.each([
    ['q4h', 4],
    ['q6h', 6],
    ['q8h', 8],
    ['BID', 12],
    ['TID', 8],
    ['daily', 24],
    ['Once a day', 24],
    ['Twice a day', 12],
    ['Three times a day', 8],
    ['At night', 24],
    ['BD', 12],
    ['TDS', 8],
    ['QDS', 6],
    ['1-0-1', 12],
    ['1-1-1', 8],
    ['0-0-1', 24],
    ['5 times a day', 24 / 5],
    ['Twice a day for 1 week', 12],
  ])('%s is every %s hours', (frequency, hours) => {
    expect(doseIntervalHours(frequency)).toBe(hours);
  });

  it.each([
    ['Once a week', 168],
    ['weekly', 168],
    ['Twice a week', 72],
    ['Alternate days', 48],
    ['EOD', 48],
    ['every 2 days', 48],
    ['every 3 weeks', 504],
    ['Once a month', 672],
    ['STAT', Infinity],
    ['single dose', Infinity],
  ])('%s is never read as a daily medicine', (frequency, hours) => {
    expect(doseIntervalHours(frequency)).toBe(hours);
  });

  it('an unreadable frequency uses the longest interval so it cannot prompt an early second dose', () => {
    expect(doseIntervalHours('every morning if needed')).toBe(24);
    expect(doseIntervalHours(undefined)).toBe(24);
  });
});

describe('administrationBlock (CLIN-13 double-dose guard)', () => {
  const base = { prescriptionId: 'rx-1', medicationName: 'Insulin Lispro', frequency: 'q4h', now };

  it('blocks a second administration of the same dose inside the interval', () => {
    const block = administrationBlock({ ...base, administrations: [given(1)] });
    expect(block.blocked).toBe(true);
    expect(block.nextDueAt?.getTime()).toBe(now.getTime() + 3 * HOUR);
  });

  it('allows the next dose once the interval has passed', () => {
    expect(administrationBlock({ ...base, administrations: [given(4.5)] }).blocked).toBe(false);
  });

  it('uses the most recent given dose', () => {
    const block = administrationBlock({ ...base, administrations: [given(9), given(2)] });
    expect(block.blocked).toBe(true);
    expect(block.lastGivenAt?.getTime()).toBe(now.getTime() - 2 * HOUR);
  });

  it('accepts the DB vocabulary "given"', () => {
    expect(
      administrationBlock({ ...base, administrations: [given(1, { status: 'given' })] }).blocked
    ).toBe(true);
  });

  it('ignores refused, held and withheld doses', () => {
    for (const status of ['refused', 'held', 'withheld', 'not_given']) {
      expect(
        administrationBlock({ ...base, administrations: [given(1, { status })] }).blocked
      ).toBe(false);
    }
  });

  it('ignores doses of another prescription or another drug', () => {
    expect(
      administrationBlock({ ...base, administrations: [given(1, { prescription_id: 'rx-2' })] })
        .blocked
    ).toBe(false);
    expect(
      administrationBlock({
        ...base,
        administrations: [given(1, { medication_name: 'Metformin' })],
      }).blocked
    ).toBe(false);
  });
});

describe('which line of the prescription a dose belongs to', () => {
  const line = {
    prescriptionId: 'rx-1',
    prescriptionItemId: 'item-1',
    medicationName: 'Insulin Lispro',
    frequency: 'Once a day',
    now,
  };

  it('uses the line id: the morning dose does not block the night line of the same drug', () => {
    const morning = given(10, { prescription_item_id: 'item-1' });
    expect(administrationBlock({ ...line, administrations: [morning] }).blocked).toBe(true);
    const night = { ...line, prescriptionItemId: 'item-2' };
    expect(administrationBlock({ ...night, administrations: [morning] }).blocked).toBe(false);
    expect(givenOnAnotherOrder({ ...night, administrations: [morning] })).toEqual(
      new Date(morning.administered_at)
    );
  });

  it('counts a record without a line id by prescription and drug', () => {
    expect(administrationBlock({ ...line, administrations: [given(10)] }).blocked).toBe(true);
  });

  it('shows the same drug given from another prescription, for 24 hours', () => {
    const other = (hours: number) => [given(hours, { prescription_id: 'rx-2' })];
    expect(givenOnAnotherOrder({ ...line, administrations: other(3) })).not.toBeNull();
    expect(givenOnAnotherOrder({ ...line, administrations: other(25) })).toBeNull();
    expect(givenOnAnotherOrder({ ...line, administrations: [given(3)] })).toBeNull();
  });

  it('a single dose stays given', () => {
    const block = administrationBlock({
      ...line,
      frequency: 'STAT',
      administrations: [given(500)],
    });
    expect(block).toMatchObject({ blocked: true, nextDueAt: null });
  });
});

describe('as-needed orders', () => {
  it.each(['PRN', 'SOS', 'When needed', 'q6h PRN', 'as needed', 'if required', '1 tab s.o.s'])(
    '%s is as needed',
    (frequency) => expect(isAsNeeded({ frequency })).toBe(true)
  );

  it('reads it from the instructions too, and never from a drug or a time', () => {
    expect(isAsNeeded({ frequency: 'q6h', instructions: 'SOS for fever' })).toBe(true);
    expect(isAsNeeded({ frequency: 'Twice a day', instructions: 'After food' })).toBe(false);
  });

  it('is blocked only inside an interval that the doctor wrote', () => {
    const line = { prescriptionId: 'rx-1', medicationName: 'Insulin Lispro', now };
    const administrations = [given(2)];
    expect(administrationBlock({ ...line, administrations, frequency: 'q6h PRN' })).toMatchObject({
      blocked: true,
    });
    expect(administrationBlock({ ...line, administrations, frequency: 'When needed' })).toEqual({
      blocked: false,
      lastGivenAt: new Date(administrations[0].administered_at),
      nextDueAt: null,
      tooCloseTo: null,
    });
  });
});

describe('isSameLocalDay (CLIN-13 "today" counters)', () => {
  it('treats two times on one local calendar day as the same day', () => {
    expect(isSameLocalDay(new Date(2026, 10, 5, 0, 10), new Date(2026, 10, 5, 23, 50))).toBe(true);
  });

  it('separates local midnight', () => {
    expect(isSameLocalDay(new Date(2026, 10, 5, 23, 59), new Date(2026, 10, 6, 0, 1))).toBe(false);
  });
});

describe('a dose that was given earlier', () => {
  const base = { prescriptionId: 'rx-1', medicationName: 'Insulin Lispro', frequency: 'q4h' };
  const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * HOUR);

  it('is judged at the time it was given, not at the time it is written down', () => {
    // Given 6 hours ago: due now, but it was not due 3 hours ago.
    const administrations = [given(6)];
    expect(administrationBlock({ ...base, administrations, now }).blocked).toBe(false);
    expect(administrationBlock({ ...base, administrations, now: at(3) })).toMatchObject({
      blocked: true,
      tooCloseTo: at(6),
    });
    expect(administrationBlock({ ...base, administrations, now: at(2) }).blocked).toBe(false);
  });

  it('is blocked by a dose that was given after it, too', () => {
    const administrations = [given(1)];
    expect(administrationBlock({ ...base, administrations, now: at(3) })).toMatchObject({
      blocked: true,
      tooCloseTo: at(1),
    });
    expect(administrationBlock({ ...base, administrations, now: at(6) }).blocked).toBe(false);
  });

  it('finds the same medicine from another order on either side of it', () => {
    const administrations = [given(1, { prescription_id: 'rx-2' })];
    expect(givenOnAnotherOrder({ ...base, administrations, now: at(3) })).toEqual(at(1));
  });

  it.each([
    ['14:20', new Date(2026, 11, 28, 14, 20)],
    ['03:00', new Date(2026, 11, 28, 3, 0)],
    ['14:30', new Date(2026, 11, 28, 14, 30)],
    // In the future, and more than 12 hours back when read as yesterday.
    ['14:31', null],
    ['02:29', null],
    ['', null],
    ['25:00', null],
  ])('at 14:30, "%s" is %s', (clock, expected) => {
    expect(timeInLastHours(clock, new Date(2026, 11, 28, 14, 30, 20))).toEqual(expected);
  });

  it('reads a time before midnight as yesterday', () => {
    expect(timeInLastHours('22:30', new Date(2026, 11, 28, 1, 0))).toEqual(
      new Date(2026, 11, 27, 22, 30)
    );
  });
});
