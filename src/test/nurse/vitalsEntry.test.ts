import { describe, expect, it } from 'vitest';
import {
  assessVitals,
  EMPTY_VITALS,
  news2Line,
  vitalSignsRow,
  type VitalsEntry,
} from '@/components/nurse/vitalsEntry';
import { schemaProblems } from '../../../tests/support/schema';

const bornYearsAgo = (years: number) => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
};
const ADULT = bornYearsAgo(40);
const CHILD = bornYearsAgo(2);

const normal: VitalsEntry = {
  ...EMPTY_VITALS,
  blood_pressure_systolic: '120',
  blood_pressure_diastolic: '80',
  heart_rate: '72',
  oxygen_saturation: '98',
  temperature: '36.8',
  respiratory_rate: '16',
  onOxygen: 'no',
  consciousness: 'alert',
};
const score = (over: Partial<VitalsEntry>) =>
  assessVitals({ ...normal, ...over }, ADULT).news2!.score;

/** Royal College of Physicians, NEWS2 chart: every band, at both of its edges. */
const TABLE: [keyof VitalsEntry, [reading: string, points: number][]][] = [
  [
    'respiratory_rate',
    [
      ['8', 3],
      ['9', 1],
      ['11', 1],
      ['12', 0],
      ['20', 0],
      ['21', 2],
      ['24', 2],
      ['25', 3],
    ],
  ],
  [
    'oxygen_saturation',
    [
      ['91', 3],
      ['92', 2],
      ['93', 2],
      ['94', 1],
      ['95', 1],
      ['96', 0],
    ],
  ],
  [
    'blood_pressure_systolic',
    [
      ['90', 3],
      ['91', 2],
      ['100', 2],
      ['101', 1],
      ['110', 1],
      ['111', 0],
      ['219', 0],
      ['220', 3],
    ],
  ],
  [
    'heart_rate',
    [
      ['40', 3],
      ['41', 1],
      ['50', 1],
      ['51', 0],
      ['90', 0],
      ['91', 1],
      ['110', 1],
      ['111', 2],
      ['130', 2],
      ['131', 3],
    ],
  ],
  [
    'temperature',
    [
      ['35.0', 3],
      ['35.1', 1],
      ['36.0', 1],
      ['36.1', 0],
      ['38.0', 0],
      ['38.1', 1],
      ['39.0', 1],
      ['39.1', 2],
    ],
  ],
  [
    'consciousness',
    [
      ['alert', 0],
      ['confusion', 3],
      ['voice', 3],
      ['pain', 3],
      ['unresponsive', 3],
    ],
  ],
  [
    'onOxygen',
    [
      ['no', 0],
      ['yes', 2],
    ],
  ],
];

describe('NEWS2 for adults', () => {
  it.each(TABLE.flatMap(([field, bands]) => bands.map((band) => [field, ...band] as const)))(
    '%s %s scores %i',
    (field, reading, points) => {
      expect(score({ blood_pressure_diastolic: '', [field]: reading })).toBe(points);
    }
  );

  it.each([
    [{ respiratory_rate: '21', heart_rate: '95' }, 3, 'low risk'],
    [{ respiratory_rate: '25' }, 3, 'low to medium risk'],
    [{ respiratory_rate: '21', heart_rate: '111', oxygen_saturation: '95' }, 5, 'medium risk'],
    [{ respiratory_rate: '25', heart_rate: '131', temperature: '38.5' }, 7, 'high risk'],
  ])('%o: %i, %s', (over, points, risk) => {
    expect(assessVitals({ ...normal, ...over }, ADULT).news2).toMatchObject({
      score: points,
      risk,
      missing: [],
    });
  });

  it('says what is missing instead of calling a partial score low', () => {
    const { news2 } = assessVitals({ ...EMPTY_VITALS, heart_rate: '95' }, ADULT);
    expect(news2Line(news2!)).toBe(
      'NEWS2 at least 1. Not recorded: respiratory rate, SpO2, oxygen or room air, systolic BP, alertness, temperature'
    );
  });

  it('gives no score when nothing was measured', () => {
    expect(assessVitals(EMPTY_VITALS, ADULT)).toMatchObject({ news2: null, hasReading: false });
  });
});

describe('when the doctor must be told', () => {
  it.each([
    [{ oxygen_saturation: '88' }, /SpO2 88/],
    [{ blood_pressure_systolic: '82', blood_pressure_diastolic: '50' }, /Hypotension/],
    [{ temperature: '39.4' }, /39.4°C/],
    [{ consciousness: 'confusion' as const }, /Mental Status/],
    [{ respiratory_rate: '22', heart_rate: '112', oxygen_saturation: '95' }, /NEWS2 5/],
  ])('%o', (over, reason) => {
    expect(assessVitals({ ...normal, ...over }, ADULT).critical.join()).toMatch(reason);
  });

  it('ignores a number that cannot be right, which must be corrected first', () => {
    const typo = assessVitals({ ...normal, temperature: '101.3' }, ADULT);
    expect(typo.isValid).toBe(false);
    expect(typo.critical).toEqual([]);
    expect(typo.news2).toMatchObject({ score: 0, missing: ['temperature'] });
  });

  it('is not raised by normal readings', () => {
    expect(assessVitals(normal, ADULT).critical).toEqual([]);
  });
});

describe('under 16', () => {
  it('gives no NEWS2, and no alarm for a heart rate that is normal at that age', () => {
    const child = assessVitals(
      { ...normal, heart_rate: '128', respiratory_rate: '28', blood_pressure_systolic: '88' },
      CHILD
    );
    expect(child).toMatchObject({ isChild: true, news2: null, critical: [] });
  });

  it('still raises low oxygen, high fever and altered alertness', () => {
    const child = assessVitals(
      { ...EMPTY_VITALS, oxygen_saturation: '86', temperature: '39.8', consciousness: 'voice' },
      CHILD
    );
    expect(child.critical).toHaveLength(3);
  });

  it('starts at the 16th birthday', () => {
    expect(assessVitals(normal, bornYearsAgo(16)).isChild).toBe(false);
    expect(assessVitals(normal, bornYearsAgo(15)).isChild).toBe(true);
    expect(assessVitals(normal, null).isChild).toBe(false);
  });
});

describe('the saved row', () => {
  const about = { id: 'v1', patientId: 'p1', hospitalId: 'h1', recordedBy: 'n1' };

  it('fits the live table and keeps blanks as null, not 0', () => {
    const entry = { ...EMPTY_VITALS, heart_rate: '88', pain_level: '0', onOxygen: 'yes' as const };
    const row = vitalSignsRow(entry, assessVitals(entry, ADULT), { ...about, note: ' Restless ' });
    expect(schemaProblems('vital_signs', row)).toEqual([]);
    expect(row).toMatchObject({
      heart_rate: 88,
      pain_level: 0,
      blood_pressure_systolic: null,
      oxygen_saturation: null,
      temperature: null,
      weight: null,
      bmi: null,
    });
    expect(row.notes).toMatch(/^On oxygen\. NEWS2 at least 2\. .*\. Restless$/);
  });

  it('refuses impossible readings', () => {
    const entry = { ...normal, temperature: '98.6', blood_pressure_diastolic: '130' };
    const { isValid, errors } = assessVitals(entry, ADULT);
    expect(isValid).toBe(false);
    expect(Object.keys(errors).sort()).toEqual(['bloodPressure', 'temperature']);
  });
});
