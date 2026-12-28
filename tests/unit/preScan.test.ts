import { describe, expect, it } from 'vitest';

import { checkPreScan, unanswered, type PreScanAnswers } from '@/components/radiology/preScan';

const TODAY = new Date('2026-03-17T10:00:00');
const woman = { date_of_birth: '1994-05-02', gender: 'female' };
const man = { date_of_birth: '1961-01-09', gender: 'male' };

const answers = (
  ordered: Parameters<typeof unanswered>[0],
  given: Partial<PreScanAnswers> = {}
): PreScanAnswers => ({ ...unanswered(ordered), identityChecked: true, ...given });

describe('checks before a scan', () => {
  it('opens with no answer filled in and lets nobody through', () => {
    const blank = unanswered({ modality: 'ct', contrastProtocol: 'iv_contrast' });
    expect(blank).toMatchObject({
      pregnancy: '',
      egfr: '',
      creatinine: '',
      identityChecked: false,
    });
    const check = checkPreScan(blank, woman, TODAY);
    expect(check.open).toEqual(['name and MRN', 'pregnancy', 'eGFR']);
    expect(check.record).toBeNull();
  });

  it('uses the age and sex on the record', () => {
    const check = checkPreScan(
      answers({ modality: 'xray', contrastProtocol: 'none' }, { pregnancy: 'negative' }),
      woman,
      TODAY
    );
    expect(check).toMatchObject({
      open: [],
      blockers: [],
      record: { patientAge: 31, patientGender: 'female', pregnancyAnswer: 'negative' },
    });
    expect(
      checkPreScan(answers({ modality: 'xray', contrastProtocol: 'none' }), man, TODAY).record
    ).toMatchObject({ patientAge: 65, patientGender: 'male' });
  });

  it.each([
    ['no date of birth', { date_of_birth: null, gender: 'female' }],
    ['no sex', { date_of_birth: '1994-05-02', gender: null }],
    ['another sex', { date_of_birth: '1994-05-02', gender: 'other' }],
  ])('asks about pregnancy when the record has %s', (_what, patient) => {
    const open = answers({ modality: 'xray', contrastProtocol: 'none' });
    expect(checkPreScan(open, patient, TODAY).open).toEqual(['pregnancy']);
    const pregnant = checkPreScan({ ...open, pregnancy: 'pregnant' }, patient, TODAY);
    expect(pregnant.blockers).toHaveLength(1);
    expect(pregnant.record).toBeNull();
  });

  it('does not scan a pregnant patient, and lets a woman through who cannot be pregnant', () => {
    const ct = { modality: 'ct', contrastProtocol: 'none' } as const;
    expect(checkPreScan(answers(ct, { pregnancy: 'pregnant' }), woman, TODAY)).toMatchObject({
      blockers: [expect.stringMatching(/pregnant/i)],
      record: null,
    });
    expect(
      checkPreScan(answers(ct, { pregnancy: 'cannot_be_pregnant' }), woman, TODAY).record
    ).toMatchObject({ pregnancyAnswer: 'cannot_be_pregnant' });
  });

  it('waits for the eGFR before IV contrast and stops below 30', () => {
    const ct = { modality: 'ct', contrastProtocol: 'triple_phase' } as const;
    expect(checkPreScan(answers(ct), man, TODAY).open).toEqual(['eGFR']);
    expect(checkPreScan(answers(ct, { egfr: 'abc' }), man, TODAY).open).toEqual(['eGFR']);
    expect(checkPreScan(answers(ct, { egfr: '24' }), man, TODAY)).toMatchObject({ record: null });
    expect(checkPreScan(answers(ct, { egfr: '38' }), man, TODAY)).toMatchObject({
      warnings: [expect.any(String)],
      record: { egfrValue: 38 },
    });
  });

  it('shows a danger at once, even while another question is open', () => {
    const check = checkPreScan(
      answers({ modality: 'ct', contrastProtocol: 'iv_contrast' }, { egfr: '20' }),
      woman,
      TODAY
    );
    expect(check.open).toEqual(['pregnancy']);
    expect(check.blockers).toHaveLength(1);
  });

  it('needs a yes or a no for every implant before an MRI', () => {
    const mri = { modality: 'mri', contrastProtocol: 'none' } as const;
    const none = {
      hasPacemaker: 'no',
      hasCochlearImplant: 'no',
      hasAneurysmClip: 'no',
      hasFerromagneticForeignBody: 'no',
    } as const;
    expect(checkPreScan(answers(mri), man, TODAY).open).toEqual(['implants and metal']);
    expect(checkPreScan(answers(mri, { implants: none }), man, TODAY).record).not.toBeNull();
    expect(
      checkPreScan(answers(mri, { implants: { ...none, hasPacemaker: 'yes' } }), man, TODAY).record
    ).toBeNull();
  });

  it('asks for the scan and the contrast when a visit note ordered by name only', () => {
    expect(checkPreScan(answers({}), man, TODAY).open).toEqual(['type of scan']);
    expect(checkPreScan(answers({ modality: 'mri' }), man, TODAY).open).toEqual([
      'contrast',
      'implants and metal',
    ]);
  });
});
