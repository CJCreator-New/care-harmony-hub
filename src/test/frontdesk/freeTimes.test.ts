import { describe, expect, it } from 'vitest';
import { cutIntoSlots, freeTimes, overlaps } from '@/lib/hooks/appointments/freeTimes';

const hours = [{ start_time: '09:00:00', end_time: '10:00:00', slot_duration_minutes: 15 }];
const visit = (time: string, minutes: number | null = 15) => ({
  scheduled_time: time,
  duration_minutes: minutes,
});
const starts = (times: { start: string }[]) => times.map(({ start }) => start);

describe('free times of one doctor on one day', () => {
  it('cuts the weekly hours into visits and leaves out a last piece that is too short', () => {
    expect(
      starts(cutIntoSlots({ start_time: '09:00', end_time: '10:10', slot_duration_minutes: 30 }))
    ).toEqual(['09:00', '09:30']);
  });

  it('takes out what an appointment covers, even when it starts between two slots', () => {
    expect(starts(freeTimes({ slots: [], hours, booked: [visit('09:20:00', 20)] }))).toEqual([
      '09:00',
      '09:45',
    ]);
  });

  it('counts an appointment without a length as 30 minutes', () => {
    expect(starts(freeTimes({ slots: [], hours, booked: [visit('09:00:00', null)] }))).toEqual([
      '09:30',
      '09:45',
    ]);
  });

  it('lets a visit begin when the one before it ends', () => {
    expect(overlaps('09:15', 15, visit('09:00:00'))).toBe(false);
    expect(overlaps('09:14', 15, visit('09:00:00'))).toBe(true);
  });

  it('sees a visit that runs past midnight, in both directions', () => {
    const late = { scheduled_date: '2026-12-31', scheduled_time: '23:30:00', duration_minutes: 60 };
    const early = {
      scheduled_date: '2027-01-01',
      scheduled_time: '00:15:00',
      duration_minutes: 30,
    };
    expect(overlaps('00:15', 30, late, '2027-01-01')).toBe(true);
    expect(overlaps('00:30', 30, late, '2027-01-01')).toBe(false);
    expect(overlaps('23:30', 60, early, '2026-12-31')).toBe(true);
    expect(overlaps('23:30', 60, late, '2027-01-01')).toBe(false);
  });

  it('follows the slots of the day, not the weekly hours, once the day is laid out', () => {
    const slot = (id: string, start: string, end: string, is_booked: boolean | null) => ({
      id,
      start_time: start,
      end_time: end,
      is_booked,
    });
    const free = freeTimes({
      slots: [slot('b', '09:30:00', '10:00:00', null), slot('a', '09:00:00', '09:30:00', true)],
      hours,
      booked: [],
    });
    expect(free).toEqual([{ start: '09:30', minutes: 30, slotId: 'b' }]);
  });

  it('offers nothing when every slot of the day is closed', () => {
    const slots = [{ id: 'a', start_time: '09:00', end_time: '09:30', is_booked: true }];
    expect(freeTimes({ slots, hours, booked: [] })).toEqual([]);
  });

  it('does not offer what is past, or one time twice', () => {
    expect(
      starts(freeTimes({ slots: [], hours: [...hours, ...hours], booked: [], now: '09:16' }))
    ).toEqual(['09:30', '09:45']);
  });
});
