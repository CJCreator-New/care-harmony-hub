import { describe, expect, it } from 'vitest';
import {
  EMPTY_MEDICINE,
  FREQUENCIES,
  medicineLabel,
  missingFrom,
  parseDays,
  quantityFor,
  tidyDuration,
  usualDoses,
} from '@/components/prescriptions/medicine';
import { plainDirections } from '@/lib/clinical/plainDirections';
import { sameMedicine } from '@/modules/order-safety/core/drugNameMatch';

const stock = (over: object) => ({
  id: 'm',
  name: '',
  strength: null,
  generic_name: null,
  form: null,
  current_stock: 0,
  ...over,
});

describe('a medicine on the prescription', () => {
  it('works out the quantity from the directions', () => {
    const quantity = (dosage: string, frequency: string, duration: string) =>
      quantityFor({ dosage, frequency, duration });
    expect(quantity('1 tablet', 'Twice a day', '5 days')).toBe(10);
    expect(quantity('2 capsules', 'Three times a day', '1 week')).toBe(42);
    expect(quantity('½ tablet', 'At night', '5')).toBe(3);
    expect(quantity('1 tablet', '1-0-1', '10 days')).toBe(20);
  });

  it('leaves the quantity open when the directions do not say it', () => {
    const quantity = (dosage: string, frequency: string, duration: string) =>
      quantityFor({ dosage, frequency, duration });
    expect(quantity('1 tablet', 'When needed', '5 days')).toBeNull();
    expect(quantity('5 ml', 'Twice a day', '5 days')).toBeNull();
    expect(quantity('1 tablet', 'Twice a day', '')).toBeNull();
    expect(quantity('1 tablet', 'Twice a day', 'until review')).toBeNull();
  });

  it('offers only frequencies that the patient can read', () => {
    for (const frequency of FREQUENCIES) {
      expect(plainDirections({ frequency }).toLowerCase()).toContain(frequency.toLowerCase());
    }
  });

  it('keeps the generic name of a brand, so that the checks know it', () => {
    const crocin = medicineLabel(
      stock({ name: 'Crocin', strength: '500 mg', generic_name: 'Paracetamol' })
    );
    expect(crocin).toBe('Crocin 500 mg (Paracetamol)');
    expect(sameMedicine(crocin, 'paracetamol')).toBe(true);
    expect(
      medicineLabel(
        stock({
          name: 'Metformin 500 mg',
          strength: '500 mg',
          generic_name: 'Metformin hydrochloride',
        })
      )
    ).toBe('Metformin 500 mg');
  });

  it('reads and tidies the number of days', () => {
    expect([parseDays('5'), parseDays('2 weeks'), parseDays('x 7 days')]).toEqual([5, 14, 7]);
    expect(parseDays('5-7 days')).toBeUndefined();
    expect([tidyDuration('5'), tidyDuration('1'), tidyDuration('2 weeks')]).toEqual([
      '5 days',
      '1 day',
      '2 weeks',
    ]);
  });

  it('needs a medicine, how much and how often, and nothing else', () => {
    expect(Object.keys(missingFrom(EMPTY_MEDICINE))).toEqual([
      'medication_name',
      'dosage',
      'frequency',
    ]);
    expect(
      missingFrom({
        ...EMPTY_MEDICINE,
        medication_name: 'ORS',
        dosage: '1 sachet',
        frequency: 'When needed',
      })
    ).toEqual({});
  });

  it('offers usual doses only for forms that are counted', () => {
    expect(usualDoses('Tablet')).toEqual(['½ tablet', '1 tablet', '2 tablets']);
    expect(usualDoses('Syrup')).toEqual([]);
  });
});
