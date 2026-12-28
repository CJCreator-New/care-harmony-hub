import { describe, expect, it } from 'vitest';
import {
  draftFrom,
  type UpdateVisit,
  type VisitDraft,
} from '@/components/consultations/useVisitDraft';
import { missingToClose, soapNote } from '@/components/consultations/visitRules';
import {
  addPrompts,
  dropUnanswered,
  HISTORY_PROMPTS,
  TEMPLATES,
} from '@/components/consultations/prompts';
import { commitTyped, NOTHING_TYPED } from '@/components/consultations/typedOrders';
import { EMPTY_MEDICINE } from '@/components/prescriptions/medicine';

const draft = (over: Partial<VisitDraft> = {}): VisitDraft => ({
  ...draftFrom({} as any),
  ...over,
});
const amoxicillin = {
  ...EMPTY_MEDICINE,
  medication_name: 'Amoxicillin 500 mg',
  dosage: '1 capsule',
  frequency: 'Three times a day',
  duration: '5',
};

/** `update` as the page has it, on a plain object. */
function editable(start = draft()) {
  const state = { draft: start };
  const update: UpdateVisit = (field, value) => {
    const current = state.draft[field];
    state.draft = {
      ...state.draft,
      [field]: typeof value === 'function' ? (value as any)(current) : value,
    };
  };
  return { state, update };
}

describe('what a note needs before it can be closed', () => {
  it('asks for the complaint, an impression and a plan', () => {
    expect(missingToClose(draft()).map(({ what }) => what)).toEqual([
      'Chief complaint',
      'Diagnosis or impression',
      'Plan',
    ]);
  });

  it('accepts words without a code, an order as the plan, and no examination', () => {
    const note = draft({
      chief_complaint: 'Cough',
      diagnoses: [
        { id: '1', icd_code: '', description: 'Viral illness', type: 'primary', added_at: '' },
      ],
      prescriptions: [amoxicillin],
    });
    expect(missingToClose(note)).toEqual([]);
  });
});

describe('the SOAP note', () => {
  it('is written from the earlier steps', () => {
    const note = soapNote(
      draft({
        chief_complaint: 'Cough',
        history_of_present_illness: 'Onset: Monday',
        symptoms: ['Fever'],
        physical_examination: { respiratory: 'Wheeze', skin: '' },
        diagnoses: [
          { id: '1', icd_code: 'J45', description: 'Asthma', type: 'differential', added_at: '' },
        ],
        treatment_plan: 'Rest',
        prescriptions: [amoxicillin],
        lab_orders: [{ test: 'CBC', priority: 'urgent', notes: '' }],
      }),
      [{ label: 'HR', value: '88 bpm' }]
    );
    expect(Object.fromEntries(note.map(({ title, lines }) => [title, lines]))).toEqual({
      Subjective: ['Cough', 'Onset: Monday', 'Symptoms: Fever'],
      Objective: ['HR 88 bpm', 'Respiratory: Wheeze'],
      Assessment: ['Asthma (J45); differential'],
      Plan: ['Rest', 'Amoxicillin 500 mg, 1 capsule, Three times a day, 5', 'Test: CBC (urgent)'],
    });
  });
});

describe('prompts', () => {
  it('go below what the doctor wrote, and are asked once', () => {
    const once = addPrompts('Came by bus.', HISTORY_PROMPTS.OPQRST);
    expect(once.startsWith('Came by bus.\nOnset: ')).toBe(true);
    expect(addPrompts(once, HISTORY_PROMPTS.OPQRST)).toBe(once.trimEnd());
  });

  it('are not saved when nobody answered them', () => {
    expect(
      dropUnanswered(
        'Onset: Monday\nLocation: \nDuration:\nabout a week\nTiming: \nSeverity (1-10): 4'
      )
    ).toBe('Onset: Monday\nDuration:\nabout a week\nSeverity (1-10): 4');
    expect(dropUnanswered('Medicines:\nnone')).toBe('Medicines:\nnone');
  });

  it('never state a finding: a template only asks', () => {
    for (const { history, examination } of TEMPLATES) {
      const text = addPrompts('', [...history, ...Object.values(examination).flat()]);
      expect(dropUnanswered(text)).toBe('');
    }
  });
});

describe('rows that are typed and not added', () => {
  it('are added on going on: a medicine, a test, a referral and a symptom', () => {
    const { state, update } = editable();
    const left = commitTyped(
      {
        symptom: 'Fever ',
        medicine: amoxicillin,
        test: { test: 'CBC', priority: 'urgent', notes: '' },
        referral: { specialty: 'ENT', reason: '', urgency: 'routine' },
      },
      update
    );
    expect(left).toEqual(NOTHING_TYPED);
    expect(state.draft.symptoms).toEqual(['Fever']);
    expect(state.draft.prescriptions).toMatchObject([
      { medication_name: 'Amoxicillin 500 mg', duration: '5 days' },
    ]);
    expect(state.draft.lab_orders).toMatchObject([{ test: 'CBC', priority: 'urgent' }]);
    expect(state.draft.referrals).toHaveLength(1);
  });

  it('keep a medicine without a dose typed, instead of prescribing it or losing it', () => {
    const { state, update } = editable();
    const medicine = { ...EMPTY_MEDICINE, medication_name: 'Amoxicillin' };
    const left = commitTyped({ ...NOTHING_TYPED, medicine }, update);
    expect(left.medicine).toEqual(medicine);
    expect(state.draft.prescriptions).toEqual([]);
  });
});
