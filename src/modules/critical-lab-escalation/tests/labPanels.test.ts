import { describe, expect, it } from 'vitest';

import {
  STANDARD_LAB_PANELS,
  evaluateLabPanel,
  evaluateNumericParameter,
  matchLabPanel,
  type LabPatientContext,
} from '../index';

const { cbc, bmp, cardiac, coag, lft } = STANDARD_LAB_PANELS;
const parameter = (panel: typeof cbc, id: string) => panel.parameters.find((p) => p.id === id)!;
const statusOf = (panel: typeof cbc, id: string, value: number, patient?: LabPatientContext) =>
  evaluateNumericParameter(parameter(panel, id), value, patient).status;

describe('critical limits', () => {
  it.each([
    [bmp, 'k', 4.2, 'normal'],
    [bmp, 'k', 3.2, 'low'],
    [bmp, 'k', 2.8, 'critical_low'],
    [bmp, 'k', 6.2, 'critical_high'],
    [cardiac, 'trop', 0.01, 'normal'],
    [cardiac, 'trop', 0.12, 'high'],
    [cardiac, 'trop', 0.85, 'critical_high'],
    [cbc, 'plt', 280, 'normal'],
    [cbc, 'plt', 14, 'critical_low'],
  ])('grades %o %s %d as %s', (panel, id, value, status) => {
    expect(statusOf(panel, id, value)).toBe(status);
  });
});

describe('ranges by age and sex', () => {
  it('judges a newborn by the limits for newborns (CLIN-16)', () => {
    expect(statusOf(bmp, 'k', 6.3, { ageYears: 0.01, sex: 'male' })).toBe('high');
    expect(statusOf(bmp, 'k', 6.3, { ageYears: 45, sex: 'male' })).toBe('critical_high');
    expect(statusOf(cbc, 'hgb', 21, { ageYears: 0, sex: 'male' })).toBe('normal');
  });

  it.each(['male', 'M'])('knows the sex "%s" as the patient record writes it', (sex) => {
    expect(statusOf(cbc, 'hgb', 12.5, { ageYears: 40, sex })).toBe('low');
  });

  it('keeps 12.5 g/dL normal for a woman, and when age or sex is not recorded', () => {
    expect(statusOf(cbc, 'hgb', 12.5, { ageYears: 40, sex: 'female' })).toBe('normal');
    expect(statusOf(cbc, 'hgb', 12.5)).toBe('normal');
    expect(statusOf(cbc, 'hgb', 12.5, { ageYears: null, sex: null })).toBe('normal');
  });
});

describe('the panel for a test', () => {
  it.each([
    ['Complete Blood Count (CBC)', cbc],
    ['Haemoglobin', cbc],
    ['Hb', cbc],
    ['Haemogram', cbc],
    ['Serum Electrolytes & Glucose', bmp],
    ['Serum sodium', bmp],
    ['Kidney function test (KFT)', bmp],
    ['Fasting blood sugar', bmp],
    ['High-Sensitivity Troponin I', cardiac],
    ['NT-proBNP', cardiac],
    ['CK-MB', cardiac],
    ['PT/INR', coag],
    ['Prothrombin time', coag],
    ['Liver Function Panel (LFT)', lft],
    ['AST', lft],
  ])('"%s"', (testName, panel) => {
    expect(matchLabPanel(testName)).toBe(panel);
  });

  it.each([
    'Fasting Lipid Profile',
    'Parathyroid Hormone (PTH)',
    'Gastrin',
    'Respiratory Viral PCR',
    // Same word, other limits: a value of these must not be graded with the limits for blood.
    'Haemoglobin A1c',
    'Glycated haemoglobin',
    'Hemoglobin electrophoresis',
    'Urine creatinine',
    '24-hour urine calcium',
    'CSF glucose',
    'Pleural fluid glucose',
    'Creatinine clearance',
    'Ionised calcium',
    'G6PD (glucose-6-phosphate dehydrogenase)',
  ])('has none for "%s"', (testName) => {
    expect(matchLabPanel(testName)).toBeNull();
  });
});

describe('the report', () => {
  it('says each value with its normal range in plain words', () => {
    const { formattedReport, criticalSummary, hasCriticalPanic } = evaluateLabPanel(bmp, {
      k: '6.5',
      na: '138',
      glu: '60',
      ca: '',
    });
    expect(formattedReport).toBe(
      [
        'Potassium (K+): 6.5 mmol/L, critical high (normal 3.5 to 5.1 mmol/L)',
        'Sodium (Na+): 138 mmol/L (normal 135 to 145 mmol/L)',
        'Glucose (Fasting/Random): 60 mg/dL, low (normal 70 to 105 mg/dL)',
      ].join('\n')
    );
    expect(hasCriticalPanic).toBe(true);
    expect(criticalSummary).toBe('Potassium (K+) 6.5 mmol/L');
  });

  it('has no critical summary when nothing is critical', () => {
    const result = evaluateLabPanel(bmp, { k: '4.1', na: 140 });
    expect(result.hasCriticalPanic).toBe(false);
    expect(result.criticalSummary).toBe('');
  });
});
