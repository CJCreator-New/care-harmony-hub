/** The schema helper guards everything else, so it is tested against questions with known answers. */
import { describe, expect, it } from 'vitest';
import { requestProblems, selectProblems } from '../support/schema';

const rest = (path: string) => new URL(`https://x.supabase.co/rest/v1/${path}`);

describe('what the live database would refuse', () => {
  it.each([
    ['patients', 'id, first_name, last_name'],
    ['patients', '*'],
    ['appointments', 'id, patient:patients!appointments_patient_id_fkey(id, first_name)'],
    ['appointments', 'id,patients!inner(first_name)'],
    ['lab_orders', 'id, count:id.count()'],
    ['invoices', 'total::text, renamed:paid_amount'],
  ])('answers %s: %s', (table, select) => {
    expect(selectProblems(table, select)).toEqual([]);
  });

  it.each([
    ['no_such_table', '*', /no such table/],
    ['patients', 'id, blood_colour', /patients\.blood_colour: no such column/],
    ['appointments', 'patients(blood_colour)', /patients\.blood_colour/],
    ['appointments', 'patients!wrong_fkey(id)', /no foreign key leads there/],
    ['patients', 'suppliers(id)', /no foreign key leads there/],
  ])('refuses %s: %s', (table, select, problem) => {
    expect(selectProblems(table, select).join()).toMatch(problem);
  });

  it('reads filters, ordering and written rows too', () => {
    expect(
      requestProblems('GET', rest('patients?select=id&mrn=eq.1&order=created_at.desc'))
    ).toEqual([]);
    expect(requestProblems('GET', rest('patients?select=id&colour=eq.red'))).toEqual([
      'patients.colour: no such column',
    ]);
    expect(requestProblems('GET', rest('patients?or=(mrn.ilike.*a*,colour.eq.red)'))).toEqual([
      'patients.colour: no such column',
    ]);
    expect(requestProblems('PATCH', rest('patients?id=eq.1'), { colour: 'red' })).toEqual([
      'patients.colour: no such column',
    ]);
  });

  it('knows functions and their arguments', () => {
    expect(requestProblems('POST', rest('rpc/generate_mrn'), {}).join()).not.toMatch(
      /no such function/
    );
    expect(requestProblems('POST', rest('rpc/no_such_function'), {})).toEqual([
      'no_such_function(): no such function',
    ]);
  });
});
