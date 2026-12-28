import { EMPTY_MEDICINE, isTyped, missingFrom, tidyDuration } from '../prescriptions/medicine';
import type { LabOrderDraft, PrescriptionDraft } from './finishVisit';
import type { ReferralDraft, UpdateVisit } from './useVisitDraft';

/** What the doctor has typed in the "add" rows and not added yet. The page keeps it over steps. */
export interface TypedOrders {
  symptom: string;
  medicine: PrescriptionDraft;
  test: LabOrderDraft;
  referral: ReferralDraft;
}

export const NOTHING_TYPED: TypedOrders = {
  symptom: '',
  medicine: EMPTY_MEDICINE,
  test: { test: '', priority: 'routine', notes: '' },
  referral: { specialty: '', reason: '', urgency: 'routine' },
};

export const addMedicine = (update: UpdateVisit, medicine: PrescriptionDraft) =>
  update('prescriptions', (now) => [
    ...now,
    {
      ...medicine,
      medication_name: medicine.medication_name.trim(),
      duration: tidyDuration(medicine.duration),
    },
  ]);

/**
 * Adds every row that is complete, so that going on never loses one. A medicine that misses its
 * dose or frequency stays typed: nobody else can fill that in.
 */
export function commitTyped(typed: TypedOrders, update: UpdateVisit): TypedOrders {
  const { symptom, medicine, test, referral } = typed;
  if (symptom.trim()) update('symptoms', (now) => [...now, symptom.trim()]);
  if (test.test.trim()) {
    update('lab_orders', (now) => [...now, { ...test, test: test.test.trim() }]);
  }
  if (referral.specialty.trim()) update('referrals', (now) => [...now, referral]);
  // A reason without a specialty is not a referral yet, but it is not thrown away either.
  const left = referral.specialty.trim() ? NOTHING_TYPED : { ...NOTHING_TYPED, referral };

  if (!isTyped(medicine)) return left;
  if (Object.keys(missingFrom(medicine)).length > 0) return { ...left, medicine };
  addMedicine(update, medicine);
  return left;
}
