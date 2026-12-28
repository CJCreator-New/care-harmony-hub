/**
 * The safety check a pharmacist sees before approving. The rules for giving medicines out are
 * tested in dispensePrescription.test.ts and prescriptionQueue.test.tsx.
 */
import { describe, it, expect } from 'vitest';
import {
  HeadlessOrderSafetyEngine,
  InMemoryLocalDdiAdapter,
  MockRxNormAdapter,
  SpyAuditLoggerAdapter,
  toOrderItems,
} from '@/modules/order-safety';

// DUR screening now runs through the order-safety module (S0-07); the legacy
// usePrescriptionSafety hook was removed.
async function screen(drug: string, allergies: string[], activeMeds: string[]) {
  const engine = new HeadlessOrderSafetyEngine({
    localDdiRepo: new InMemoryLocalDdiAdapter(),
    rxNormPort: new MockRxNormAdapter(),
    auditLogger: new SpyAuditLoggerAdapter(),
  });
  return engine.evaluate({
    actor: { userId: 'pharm-1', hospitalId: 'hospital-main', role: 'pharmacist' },
    patient: {
      patientId: 'pt-1',
      hospitalId: 'hospital-main',
      ageYears: 45,
      allergies,
      activeMedications: activeMeds.map((drugName) => ({ drugName })),
    },
    items: toOrderItems([{ medication_name: drug, dosage: '20 mg', frequency: 'OD' }]),
  });
}

describe('Safety check at approval', () => {
  it('hard-stops SSRI + MAOI (cannot be overridden)', async () => {
    const result = await screen('Fluoxetine', [], ['Phenelzine']);

    const stop = result.findings.find((f) => f.kind === 'DRUG_DRUG_INTERACTION' && f.isHardStop);
    expect(stop).toBeDefined();
    expect(result.canProceed).toBe(false);
  });

  it('requires an override for Warfarin with Aspirin', async () => {
    const result = await screen('Warfarin', [], ['Aspirin']);

    const ddi = result.findings.find((f) => f.kind === 'DRUG_DRUG_INTERACTION');
    expect(ddi).toBeDefined();
    expect(ddi?.requiresPhysicianOverride || ddi?.isHardStop).toBe(true);
    expect(result.canProceed).toBe(false);
  });

  it('identifies allergy cross-reactivity for penicillin allergy and amoxicillin', async () => {
    const result = await screen('Amoxicillin', ['penicillin'], []);

    const allergy = result.findings.find((f) => f.kind === 'ALLERGY_CROSS_REACTIVITY');
    expect(allergy).toBeDefined();
    expect(allergy?.interactingSubject?.toLowerCase()).toContain('penicillin');
    expect(result.canProceed).toBe(false);
  });
});
