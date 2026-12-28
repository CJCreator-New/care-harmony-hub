import { differenceInYears, format, isValid, parseISO } from 'date-fns';

/** "17 Mar 2026". Empty for a missing or unreadable date, so callers can leave the field out. */
export const formatDay = (iso: string | null | undefined) => {
  const date = iso ? parseISO(iso) : null;
  return date && isValid(date) ? format(date, 'd MMM yyyy') : '';
};

/** "09:20:00" becomes "09:20". */
export const formatClock = (time: string | null | undefined) => time?.slice(0, 5) ?? '';

/** "41 y, male". Leaves out whatever the record does not hold. */
export const ageAndSex = (dateOfBirth: string | null | undefined, gender?: string | null) => {
  const date = dateOfBirth ? parseISO(dateOfBirth) : null;
  const age = date && isValid(date) ? `${differenceInYears(new Date(), date)} y` : null;
  return [age, gender].filter(Boolean).join(', ');
};
