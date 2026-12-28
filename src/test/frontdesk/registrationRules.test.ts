import { differenceInYears, parseISO } from 'date-fns';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_REGISTRATION,
  birthDateFromYears,
  fromSearch,
  registrationSchema,
  toNewPatient,
  type RegistrationValues,
} from '@/components/patients/PatientRegistrationRules';
import { ageAndSex, ageOf, fullName, phoneEnding } from '@/components/patients/patientFormat';
import { looksLikeSamePerson } from '@/lib/hooks/patients';

const values = (changes: Partial<RegistrationValues> = {}): RegistrationValues => ({
  ...EMPTY_REGISTRATION,
  first_name: 'Raju',
  age: '40',
  gender: 'male',
  ...changes,
});
const errors = (changes: Partial<Record<keyof RegistrationValues, unknown>>) => {
  const result = registrationSchema.safeParse({ ...values(), ...changes });
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path}: ${issue.message}`);
};

describe('what registration asks for', () => {
  it('takes one name, an age and the sex, and nothing else', () => {
    expect(errors({})).toEqual([]);
  });

  it('never assumes the sex or the age', () => {
    expect(errors({ gender: undefined })).toEqual(['gender: Choose one']);
    expect(errors({ age: '' })[0]).toMatch(/^age: Enter the age/);
    // Both at once: one round of corrections, not two.
    expect(errors({ gender: undefined, age: '' })).toHaveLength(2);
  });

  it('wants months or a date below five years, because doses depend on it', () => {
    expect(errors({ age: '3' })[0]).toMatch(/months or the date of birth/);
    expect(errors({ age: '5' })).toEqual([]);
    expect(errors({ age: '8', age_given_as: 'months' })).toEqual([]);
    expect(errors({ age: '0', age_given_as: 'months' })[0]).toMatch(/date of birth/);
  });

  it('refuses a date of birth in the future', () => {
    expect(errors({ age_given_as: 'date', date_of_birth: '2999-01-01' })[0]).toMatch(/future/);
  });

  it('refuses half a phone number, and takes none', () => {
    expect(errors({ phone: '98400' })[0]).toMatch(/10 digits/);
    expect(errors({ phone: '' })).toEqual([]);
  });
});

describe('date of birth from an age', () => {
  it.each(['2026-01-01', '2026-03-17', '2026-06-30', '2026-07-01', '2026-12-31'])(
    'is 1 July, and gives back the age the person said, on %s',
    (today) => {
      for (const age of [5, 17, 40, 99]) {
        const born = birthDateFromYears(age, parseISO(today));
        expect(born).toMatch(/-07-01$/);
        expect(differenceInYears(parseISO(today), parseISO(born))).toBe(age);
      }
    }
  );

  it('is marked as an estimate, and an exact date is not', () => {
    const today = parseISO('2026-03-17');
    expect(toNewPatient(values(), today).notes).toBe(
      'Date of birth estimated from age (40 years on 17 Mar 2026).'
    );
    expect(toNewPatient(values({ age: '8', age_given_as: 'months' }), today)).toMatchObject({
      date_of_birth: '2025-07-17',
      notes: 'Date of birth estimated from age (8 months on 17 Mar 2026).',
    });
    const exact = toNewPatient(values({ age_given_as: 'date', date_of_birth: '1986-02-03' }));
    expect(exact.date_of_birth).toBe('1986-02-03');
    expect(exact.notes).toBeUndefined();
  });
});

describe('the record that is saved', () => {
  it('leaves out what nobody asked about, so "not asked" never reads as "none"', () => {
    const patient = toNewPatient(values());
    expect(patient).not.toHaveProperty('allergies');
    expect(patient).not.toHaveProperty('blood_type');
    expect(patient.last_name).toBe('');
  });

  it('splits allergies into a list', () => {
    expect(toNewPatient(values({ allergies: 'Penicillin, Peanuts ,' })).allergies).toEqual([
      'Penicillin',
      'Peanuts',
    ]);
  });

  it('carries over what was typed in the search box', () => {
    expect(fromSearch('Lakshmi  Devi')).toEqual({ first_name: 'Lakshmi', last_name: 'Devi' });
    expect(fromSearch('98400 12345')).toEqual({ phone: '98400 12345' });
    expect(fromSearch('MRN-2610')).toEqual({});
  });
});

describe('similar people on file', () => {
  const same = looksLikeSamePerson;
  it('matches one name against a fuller one, and any name on the same phone', () => {
    expect(same({ first_name: 'raju' }, { first_name: 'Raju', last_name: 'Kumar' })).toBe(true);
    expect(
      same({ first_name: 'Raju', last_name: 'K' }, { first_name: 'Raju', last_name: 'Kumar' })
    ).toBe(true);
    expect(
      same({ first_name: 'Raju', last_name: 'Kumar' }, { first_name: 'Raju', last_name: 'Singh' })
    ).toBe(false);
    expect(
      same(
        { first_name: 'Raju', phone: '+91 98400 12345' },
        { first_name: 'Rajendra', phone: '9840012345' }
      )
    ).toBe(true);
  });
});

describe('how a patient is shown', () => {
  const today = parseISO('2026-03-17');
  it('gives small children an age in months or days', () => {
    expect(ageOf('1984-05-02', today)).toBe('41 y');
    expect(ageOf('2025-07-17', today)).toBe('8 mo');
    expect(ageOf('2026-03-05', today)).toBe('12 d');
    expect(ageOf(null, today)).toBe('');
  });

  it('copes with one name, no phone and a sex not stated', () => {
    expect(fullName({ first_name: 'Raju', last_name: '' })).toBe('Raju');
    expect(phoneEnding('+91 98400 12345')).toBe('phone ends 2345');
    expect(phoneEnding(null)).toBe('');
    expect(ageAndSex(null, 'prefer_not_to_say')).toBe('sex not stated');
  });
});
