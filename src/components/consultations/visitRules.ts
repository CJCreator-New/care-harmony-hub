import type { StructuredDiagnosis } from '@/types/icd10';
import type { VisitDraft } from './useVisitDraft';

/** The steps of a visit. The first number is 1, as in `consultations.current_step`. */
export const STEP = { history: 1, examination: 2, diagnosis: 3, treatment: 4, summary: 5 } as const;

/**
 * What a note needs before it can be closed, and why. Nothing else is compulsory: a follow-up or a
 * video visit may have no examination, and a patient may need no medicine.
 */
export const NEEDED = {
  complaint: 'Needed to close the note: the next doctor must see why the patient came.',
  diagnosis:
    'Needed to close the note: a diagnosis, or your impression in words when it is not clear yet.',
  plan: 'Needed to close the note, unless you order a medicine, a test or a referral.',
};

export function missingToClose(draft: VisitDraft): { step: number; what: string }[] {
  const hasOrder =
    draft.prescriptions.length + draft.lab_orders.length + draft.referrals.length > 0;
  return [
    ...(draft.chief_complaint.trim() ? [] : [{ step: STEP.history, what: 'Chief complaint' }]),
    ...(draft.diagnoses.length + draft.final_diagnosis.length > 0
      ? []
      : [{ step: STEP.diagnosis, what: 'Diagnosis or impression' }]),
    ...(draft.treatment_plan.trim() || hasOrder ? [] : [{ step: STEP.treatment, what: 'Plan' }]),
  ];
}

const sentence = (parts: (string | false | null | undefined)[], between = ', ') =>
  parts.filter(Boolean).join(between);

const diagnosisLine = ({ description, icd_code, type, notes }: StructuredDiagnosis) =>
  sentence(
    [
      `${description}${icd_code ? ` (${icd_code})` : ''}`,
      type !== 'primary' && type !== 'secondary' && type.replace('-', ' '),
      notes,
    ],
    '; '
  );

/** The SOAP note, written from what the doctor has already entered. Nothing is typed twice. */
export function soapNote(draft: VisitDraft, vitals: { label: string; value: string }[]) {
  const findings = Object.entries(draft.physical_examination).filter(([, text]) => text?.trim());
  return [
    {
      title: 'Subjective',
      step: STEP.history,
      lines: [
        draft.chief_complaint,
        draft.history_of_present_illness,
        draft.symptoms.length > 0 && `Symptoms: ${draft.symptoms.join(', ')}`,
      ],
    },
    {
      title: 'Objective',
      step: STEP.examination,
      lines: [
        sentence(vitals.map(({ label, value }) => `${label} ${value}`)),
        ...findings.map(([system, text]) => `${examLabel(system)}: ${text.trim()}`),
      ],
    },
    {
      title: 'Assessment',
      step: STEP.diagnosis,
      lines: draft.diagnoses.length ? draft.diagnoses.map(diagnosisLine) : draft.final_diagnosis,
    },
    {
      title: 'Plan',
      step: STEP.treatment,
      lines: [
        draft.treatment_plan,
        ...draft.prescriptions.map((item) =>
          sentence([item.medication_name, item.dosage, item.frequency, item.duration])
        ),
        ...draft.lab_orders.map(
          ({ test, priority }) =>
            `Test: ${test}${priority === 'routine' ? '' : ` (${priority === 'stat' ? 'emergency' : priority})`}`
        ),
        ...draft.referrals.map(
          ({ specialty, reason }) => `Referral: ${sentence([specialty, reason], ': ')}`
        ),
      ],
    },
  ].map(({ title, step, lines }) => ({
    title,
    step,
    lines: (lines as (string | false)[]).filter((line) => line && line.trim()) as string[],
  }));
}

export const EXAM_SYSTEMS = [
  { key: 'general', label: 'General appearance' },
  { key: 'heent', label: 'Head, eyes, ears, nose and throat' },
  { key: 'cardiovascular', label: 'Cardiovascular' },
  { key: 'respiratory', label: 'Respiratory' },
  { key: 'gastrointestinal', label: 'Gastrointestinal' },
  { key: 'musculoskeletal', label: 'Musculoskeletal' },
  { key: 'neurological', label: 'Neurological' },
  { key: 'skin', label: 'Skin' },
] as const;

/** Older notes have systems of their own, such as "primary_survey". */
export const examLabel = (key: string) =>
  EXAM_SYSTEMS.find((system) => system.key === key)?.label ??
  key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
