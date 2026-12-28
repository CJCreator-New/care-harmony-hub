import {
  differenceInDays,
  differenceInMonths,
  differenceInYears,
  format,
  isValid,
  parseISO,
} from 'date-fns';
import { phoneDigits } from '@/lib/format/phone';

/** "17 Mar 2026". Empty for a missing or unreadable date, so callers can leave the field out. */
export const formatDay = (iso: string | null | undefined) => {
  const date = iso ? parseISO(iso) : null;
  return date && isValid(date) ? format(date, 'd MMM yyyy') : '';
};

/** "09:20:00" becomes "09:20". */
export const formatClock = (time: string | null | undefined) => time?.slice(0, 5) ?? '';

/** Many people in India have one name, so the last name can be empty. */
export const fullName = (person: { first_name?: string | null; last_name?: string | null }) =>
  [person.first_name, person.last_name].filter(Boolean).join(' ');

const SEX_LABELS: Record<string, string> = { prefer_not_to_say: 'sex not stated' };

/** "41 y", "8 mo" up to two years and "12 d" up to one month: small children are dosed by it. */
export const ageOf = (dateOfBirth: string | null | undefined, today = new Date()) => {
  const date = dateOfBirth ? parseISO(dateOfBirth) : null;
  if (!date || !isValid(date) || date > today) return '';
  const months = differenceInMonths(today, date);
  if (months < 1) return `${differenceInDays(today, date)} d`;
  if (months < 24) return `${months} mo`;
  return `${differenceInYears(today, date)} y`;
};

/** "41 y, male". Leaves out whatever the record does not hold. */
export const ageAndSex = (dateOfBirth: string | null | undefined, gender?: string | null) =>
  [ageOf(dateOfBirth), gender && (SEX_LABELS[gender] ?? gender)].filter(Boolean).join(', ');

/** "phone ends 2345": enough to tell two people apart without reading a number out loud. */
export const phoneEnding = (phone: string | null | undefined) => {
  const digits = phoneDigits(phone);
  return digits.length >= 4 ? `phone ends ${digits.slice(-4)}` : '';
};
