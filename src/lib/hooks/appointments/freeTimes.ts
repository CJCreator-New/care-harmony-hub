import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';

export interface FreeTime {
  /** "09:30" */
  start: string;
  minutes: number;
  /** The row in `time_slots`, when the doctor's day has been opened slot by slot. */
  slotId?: string;
}

interface Slot {
  id: string;
  start_time: string;
  end_time: string;
  is_booked: boolean | null;
}

interface Hours {
  start_time: string;
  end_time: string;
  slot_duration_minutes: number | null;
}

interface Visit {
  /** Needed only for a visit that may be on another day than the one asked about. */
  scheduled_date?: string;
  scheduled_time: string;
  duration_minutes: number | null;
}

const DEFAULT_MINUTES = 30;

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** The day before, the day and the day after: a visit can run past midnight. */
export const daysAround = (day: string) =>
  [-1, 0, 1].map((offset) => format(addDays(parseISO(day), offset), 'yyyy-MM-dd'));

/** True when a visit of `minutes` from `start` runs into one that is booked. */
export const overlaps = (start: string, minutes: number, visit: Visit, day?: string) => {
  const from = toMinutes(start);
  const daysLater =
    day && visit.scheduled_date
      ? differenceInCalendarDays(parseISO(visit.scheduled_date), parseISO(day))
      : 0;
  const visitFrom = toMinutes(visit.scheduled_time) + daysLater * 24 * 60;
  return (
    from < visitFrom + (visit.duration_minutes ?? DEFAULT_MINUTES) && visitFrom < from + minutes
  );
};

/** Cuts a doctor's hours into visits. A last piece that is too short is left out. */
export function cutIntoSlots(hours: Hours): FreeTime[] {
  const minutes = hours.slot_duration_minutes || DEFAULT_MINUTES;
  const slots: FreeTime[] = [];
  for (
    let at = toMinutes(hours.start_time);
    at + minutes <= toMinutes(hours.end_time);
    at += minutes
  ) {
    slots.push({ start: toClock(at), minutes });
  }
  return slots;
}

/**
 * The times that can still be booked with one doctor on one day. Slots opened for the day win over
 * the weekly hours. An appointment always blocks its time, however it was booked.
 */
export function freeTimes({
  slots,
  hours,
  booked,
  day,
  now,
}: {
  slots: Slot[];
  hours: Hours[];
  booked: Visit[];
  /** The day asked about, when `booked` has visits of the days around it. */
  day?: string;
  /** "HH:mm" when the day is today: what is past cannot be booked. */
  now?: string;
}): FreeTime[] {
  const offered: FreeTime[] =
    slots.length > 0
      ? slots
          .filter((slot) => !slot.is_booked)
          .map((slot) => ({
            start: slot.start_time.slice(0, 5),
            minutes: toMinutes(slot.end_time) - toMinutes(slot.start_time),
            slotId: slot.id,
          }))
      : hours.flatMap(cutIntoSlots);

  const seen = new Set<string>();
  return offered
    .filter((time) => {
      if (seen.has(time.start) || (now && time.start < now)) return false;
      seen.add(time.start);
      return !booked.some((visit) => overlaps(time.start, time.minutes, visit, day));
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}
