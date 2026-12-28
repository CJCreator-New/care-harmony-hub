import { differenceInMinutes } from 'date-fns';

/** Whole minutes since check-in. Never negative, so a fast client clock cannot show "-1 min". */
export const minutesWaited = (checkInTime: string) =>
  Math.max(0, differenceInMinutes(new Date(), new Date(checkInTime)));

/** "41 min", "1 h 05 min". */
export const formatWait = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
