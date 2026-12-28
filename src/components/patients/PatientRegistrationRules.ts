import { differenceInMonths, format, isValid, parseISO, subMonths } from 'date-fns';
import { z } from 'zod';
import type { NewPatient } from '@/lib/hooks/patients';

/** Kept in the notes, so that anyone who sees the date of birth knows it is a guess. */
export const ESTIMATED_BIRTH_DATE = 'Date of birth estimated from age';

/** Below this, a year is too coarse for a dose: ask for months or the date of birth. */
export const EXACT_AGE_BELOW_YEARS = 5;

export const PRIORITIES = [
  ['low', 'Low'],
  ['normal', 'Normal'],
  ['high', 'High'],
  ['urgent', 'Urgent'],
  ['emergency', 'Emergency'],
] as const;

/** Someone who may be infectious waits as "urgent" or higher. The form shows what will be saved. */
export const withIsolation = (
  priority: VisitDetails['priority'],
  isolation: boolean
): VisitDetails['priority'] => (isolation && priority !== 'emergency' ? 'urgent' : priority);

/** What the queue needs to know about a person who has just been registered. */
export interface VisitDetails {
  reason: string;
  priority: (typeof PRIORITIES)[number][0];
  isolation: boolean;
  isolationReason: string;
}

const day = (date: Date) => format(date, 'yyyy-MM-dd');

/**
 * The middle of the only birth year that fits: someone who is 40 today was born in the twelve months
 * before this day 40 years ago, and 1 July always falls inside them. So the record shows the age
 * the person gave.
 */
export function birthDateFromYears(years: number, today = new Date()): string {
  const hadFirstOfJuly = today.getMonth() >= 6;
  return `${today.getFullYear() - years - (hadFirstOfJuly ? 0 : 1)}-07-01`;
}

export const birthDateFromMonths = (months: number, today = new Date()) =>
  day(subMonths(today, months));

interface AgeAnswer {
  age_given_as: 'years' | 'months' | 'date';
  age: string;
  date_of_birth: string;
}

function ageProblem({ age_given_as, age }: AgeAnswer): string | undefined {
  if (age_given_as === 'date') return undefined;
  if (!/^\d{1,3}$/.test(age.trim()))
    return 'Enter the age as a number. Ask, or make your best estimate.';
  const number = Number(age);
  if (age_given_as === 'months') {
    if (number < 1) return 'Under one month, enter the date of birth.';
    return number > 120 ? 'Over 10 years, give the age in years.' : undefined;
  }
  if (number < EXACT_AGE_BELOW_YEARS)
    return 'Under 5 years, give the age in months or the date of birth. Medicine doses depend on it.';
  return number > 120 ? 'Check the age' : undefined;
}

function birthDateProblem({ age_given_as, date_of_birth }: AgeAnswer): string | undefined {
  if (age_given_as !== 'date') return undefined;
  const date = parseISO(date_of_birth);
  if (!date_of_birth || !isValid(date)) return 'Enter the date of birth';
  if (date > new Date()) return 'This date is in the future';
  return differenceInMonths(new Date(), date) > 120 * 12 ? 'Check the year' : undefined;
}

const optional = z.string().trim();

export const registrationSchema = z
  .object({
    first_name: optional.min(1, 'Enter the name the patient uses'),
    last_name: optional,
    age_given_as: z.enum(['years', 'months', 'date']),
    age: optional,
    date_of_birth: optional,
    gender: z.enum(['female', 'male', 'other', 'prefer_not_to_say'], { error: 'Choose one' }),
    phone: optional.refine((value) => !value || value.replace(/\D/g, '').length >= 10, {
      error: 'Enter all 10 digits, or leave it empty',
    }),
    reason: optional,
    priority: z.enum(['low', 'normal', 'high', 'urgent', 'emergency']),
    isolation: z.boolean(),
    isolation_reason: optional,
    email: z.union([z.literal(''), z.email('Check the email address')]),
    address: optional,
    city: optional,
    state: optional,
    zip: optional,
    emergency_contact_name: optional,
    emergency_contact_relationship: optional,
    emergency_contact_phone: optional,
    allergies: optional,
    chronic_conditions: optional,
    blood_type: optional,
    insurance_provider: optional,
    insurance_policy_number: optional,
    notes: optional,
  })
  // Zod skips a check like these two while another field is wrong. The desk needs all errors at once.
  .refine((values) => !ageProblem(values), {
    path: ['age'],
    when: () => true,
    error: (issue) => ageProblem(issue.input as AgeAnswer),
  })
  .refine((values) => !birthDateProblem(values), {
    path: ['date_of_birth'],
    when: () => true,
    error: (issue) => birthDateProblem(issue.input as AgeAnswer),
  });

export type RegistrationValues = z.infer<typeof registrationSchema>;

export const EMPTY_REGISTRATION: Omit<RegistrationValues, 'gender'> & { gender?: undefined } = {
  first_name: '',
  last_name: '',
  age_given_as: 'years',
  age: '',
  date_of_birth: '',
  gender: undefined,
  phone: '',
  reason: '',
  priority: 'normal',
  isolation: false,
  isolation_reason: '',
  email: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  emergency_contact_name: '',
  emergency_contact_relationship: '',
  emergency_contact_phone: '',
  allergies: '',
  chronic_conditions: '',
  blood_type: '',
  insurance_provider: '',
  insurance_policy_number: '',
  notes: '',
};

const list = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/** The record to save. What nobody asked about stays empty: an unasked allergy is not "none". */
export function toNewPatient(values: RegistrationValues, today = new Date()): NewPatient {
  const estimated = values.age_given_as !== 'date';
  const date_of_birth =
    values.age_given_as === 'date'
      ? values.date_of_birth
      : values.age_given_as === 'years'
        ? birthDateFromYears(Number(values.age), today)
        : birthDateFromMonths(Number(values.age), today);
  const notes = [
    estimated &&
      `${ESTIMATED_BIRTH_DATE} (${values.age} ${values.age_given_as} on ${format(today, 'd MMM yyyy')}).`,
    values.notes,
  ]
    .filter(Boolean)
    .join('\n');

  const patient: NewPatient = {
    first_name: values.first_name,
    last_name: values.last_name,
    date_of_birth,
    gender: values.gender,
    phone: values.phone || null,
  };
  if (notes) patient.notes = notes;
  for (const field of [
    'email',
    'address',
    'city',
    'state',
    'zip',
    'emergency_contact_name',
    'emergency_contact_relationship',
    'emergency_contact_phone',
    'blood_type',
    'insurance_provider',
    'insurance_policy_number',
  ] as const) {
    if (values[field]) patient[field] = values[field];
  }
  if (list(values.allergies).length > 0) patient.allergies = list(values.allergies);
  if (list(values.chronic_conditions).length > 0)
    patient.chronic_conditions = list(values.chronic_conditions);
  return patient;
}

/** Carries what was typed in the search box into the form: a number to the phone, words to the name. */
export function fromSearch(term: string): Partial<RegistrationValues> {
  const text = term.trim();
  if (/^[\d+()\s-]{4,}$/.test(text)) return { phone: text };
  if (/\d/.test(text)) return {};
  const [first_name = '', ...rest] = text.split(/\s+/);
  return { first_name, last_name: rest.join(' ') };
}
