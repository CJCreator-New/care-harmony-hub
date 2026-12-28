/**
 * The hospital's own interaction list (`drug_interactions`), in the shape the live
 * database returns it (drizzle/migrations/0017: drug1_name / drug2_name, not
 * drug_a / drug_b). The old reader selected columns that do not exist and turned the
 * error into "no interactions", so the check never ran and nobody was told.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { liveSchema } from '../support/schema';

const db = vi.hoisted(() => ({
  pages: [] as unknown[][],
  error: null as { message: string } | null,
  selects: [] as string[],
  filters: [] as unknown[][],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(() => {
      let from = 0;
      const chain: Record<string, unknown> = {
        select: (columns: string) => (db.selects.push(columns), chain),
        eq: (...args: unknown[]) => (db.filters.push(args), chain),
        order: () => chain,
        range: (start: number) => ((from = start), chain),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            db.error
              ? { data: null, error: db.error }
              : { data: db.pages[from / 1000] ?? [], error: null }
          ).then(resolve),
      };
      return chain;
    }),
  },
}));

import { HeadlessOrderSafetyEngine } from '@/modules/order-safety/OrderSafetyEngine';
import { SupabaseLocalDdiAdapter } from '@/modules/order-safety/adapters/SupabaseAdapters';
import type {
  ClinicalActor,
  OrderItemIntent,
  PatientClinicalContext,
} from '@/modules/order-safety/types';

const row = (values: Record<string, unknown>) => ({
  drug1_rxcui: '1',
  drug2_rxcui: '2',
  severity: 'serious',
  description: 'What happens.',
  clinical_recommendation: 'What to do.',
  age_ranges: null,
  contraindicated_in_pregnancy: false,
  contraindicated_in_lactation: false,
  ...values,
});
const warfarin = row({ drug1_name: 'Warfarin', drug2_name: 'Ibuprofen' });
const azathioprine = row({ drug1_name: 'Azathioprine', drug2_name: 'Allopurinol' });
const tetracycline = row({
  drug1_name: 'Tetracycline',
  drug2_name: 'Child <8 years',
  drug2_rxcui: '0',
  severity: 'contraindicated',
  age_ranges: { min_age_months: 0, max_age_months: 96 },
});

const doctor: ClinicalActor = { userId: 'user-1', hospitalId: 'hosp-1', role: 'doctor' };
const patient = (more: Partial<PatientClinicalContext> = {}): PatientClinicalContext => ({
  patientId: 'patient-1',
  hospitalId: 'hosp-1',
  ageYears: 40,
  ageMonths: 480,
  allergies: [],
  activeMedications: [],
  ...more,
});
const item = (drugName: string, clientItemId = 'rx-0'): OrderItemIntent => ({
  clientItemId,
  drugName,
  doseMg: Number.NaN,
  route: 'PO',
  frequency: 'Once a day',
});
const audit = { logSafetyEvent: vi.fn(async () => 'log-1') };
const assess = (items: OrderItemIntent[], who = patient()) =>
  new HeadlessOrderSafetyEngine({
    localDdiRepo: new SupabaseLocalDdiAdapter(),
    auditLogger: audit,
  }).evaluate({ actor: doctor, patient: who, items });

beforeEach(() => {
  db.pages = [[warfarin, azathioprine, tetracycline]];
  db.error = null;
  db.selects = [];
  db.filters = [];
});

describe('hospital interaction list', () => {
  it('reads only columns that exist live, for this hospital only', async () => {
    await assess([item('Paracetamol 500 mg')]);

    const live = liveSchema.tables.get('drug_interactions')!.columns;
    const read = db.selects[0].split(',').map((column) => column.trim());
    expect(read.filter((column) => !live.has(column))).toEqual([]);
    expect(db.filters).toContainEqual(['hospital_id', 'hosp-1']);
  });

  it('finds a pair when the order names a strength and a form', async () => {
    const result = await assess(
      [item('Allopurinol 100 mg tablet')],
      patient({ activeMedications: [{ drugName: 'Azathioprine 50mg' }] })
    );

    expect(result.verdict).toBe('REQUIRES_OVERRIDE');
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      severity: 'SERIOUS',
      drugName: 'Allopurinol 100 mg tablet',
      interactingSubject: 'Azathioprine 50mg',
      detail: 'What happens.',
      clinicalRecommendation: 'What to do.',
    });
  });

  it('asks for one reason per pair, not one from the built-in rule and one from the list', async () => {
    const result = await assess([item('Warfarin 5 mg', 'rx-0'), item('Ibuprofen 400 mg', 'rx-1')]);

    const pair = result.findings.filter((finding) => finding.kind === 'DRUG_DRUG_INTERACTION');
    expect(pair).toHaveLength(1);
  });

  it('gives every finding its own code, so one reason cannot cover two pairs', async () => {
    db.pages = [[azathioprine, row({ drug1_name: 'Febuxostat', drug2_name: 'Azathioprine' })]];
    const result = await assess(
      [item('Azathioprine 50 mg')],
      patient({
        activeMedications: [{ drugName: 'Allopurinol 100 mg' }, { drugName: 'Febuxostat 40 mg' }],
      })
    );

    expect(new Set(result.findings.map((finding) => finding.code)).size).toBe(2);
  });

  it('stops a medicine that the list forbids at this age, and only at this age', async () => {
    const child = await assess(
      [item('Tetracycline 250 mg')],
      patient({ ageYears: 6, ageMonths: 72 })
    );
    expect(child.verdict).toBe('HARD_STOP');

    const adult = await assess([item('Tetracycline 250 mg')]);
    expect(adult.findings).toEqual([]);
  });

  it('shows a moderate pair without blocking the order', async () => {
    db.pages = [[{ ...azathioprine, severity: 'moderate' }]];
    const result = await assess([item('Azathioprine', 'a'), item('Allopurinol', 'b')]);

    expect(result.verdict).toBe('CLEARED');
    expect(result.findings.map((finding) => finding.severity)).toEqual(['MODERATE']);
  });

  it('does not match a medicine name inside another word', async () => {
    db.pages = [[row({ drug1_name: 'Iron', drug2_name: 'Allopurinol' })]];
    const result = await assess([item('Spironolactone 25 mg', 'a'), item('Allopurinol', 'b')]);

    expect(result.findings).toEqual([]);
  });

  it('reads past the first thousand rows', async () => {
    const filler = Array.from({ length: 1000 }, (_, i) =>
      row({ drug1_name: `Filler${i}`, drug2_name: 'Nothing' })
    );
    db.pages = [filler, [azathioprine]];
    const result = await assess([item('Azathioprine', 'a'), item('Allopurinol', 'b')]);

    expect(result.verdict).toBe('REQUIRES_OVERRIDE');
  });

  it('blocks when the list cannot be read (fail closed)', async () => {
    db.error = { message: 'permission denied' };
    const result = await assess([item('Paracetamol 500 mg')]);

    expect(result.verdict).toBe('INCOMPLETE_CDS');
    expect(result.canProceed).toBe(false);
  });

  it('says so when the list is empty, which is also what hidden rows look like', async () => {
    db.pages = [[]];
    const result = await assess([item('Paracetamol 500 mg')]);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      severity: 'INFORMATIONAL',
      requiresPhysicianOverride: false,
      title: "Your hospital's interaction list is empty",
    });
  });
});
