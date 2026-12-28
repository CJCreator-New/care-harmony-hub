import { differenceInYears, isValid, parseISO } from 'date-fns';

import {
  MODALITY_CONFIGS,
  validatePreScanSafety,
  type ContrastProtocol,
  type ImagingModality,
} from '@/lib/clinical/radiologyWorkflowRules';
import { usesContrast, type ClearedAnswers } from './imaging';

export const IMPLANTS = {
  hasPacemaker: 'Pacemaker or implanted defibrillator (ICD)',
  hasCochlearImplant: 'Cochlear or other hearing implant',
  hasAneurysmClip: 'Aneurysm clip in the brain',
  hasFerromagneticForeignBody: 'Metal in the eye or body',
} as const;
export type Implant = keyof typeof IMPLANTS;

export const PREGNANCY_ANSWERS = {
  negative: 'Not pregnant, test negative',
  not_pregnant: 'Not pregnant, asked and confirmed',
  cannot_be_pregnant: 'Cannot be pregnant (hysterectomy or sterilised)',
  pregnant: 'Pregnant, or may be pregnant',
} as const;
export type PregnancyAnswer = keyof typeof PREGNANCY_ANSWERS;

export interface PreScanAnswers {
  modality: ImagingModality | '';
  contrast: ContrastProtocol | '';
  identityChecked: boolean;
  pregnancy: PregnancyAnswer | '';
  lmpDate: string;
  egfr: string;
  creatinine: string;
  implants: Record<Implant, 'yes' | 'no' | ''>;
}

/** Nothing is answered for the person who asks. Only what the doctor ordered is filled in. */
export const unanswered = (ordered: {
  modality?: ImagingModality;
  contrastProtocol?: ContrastProtocol;
}): PreScanAnswers => ({
  modality: ordered.modality ?? '',
  contrast: ordered.contrastProtocol ?? '',
  identityChecked: false,
  pregnancy: '',
  lmpDate: '',
  egfr: '',
  creatinine: '',
  implants: {
    hasPacemaker: '',
    hasCochlearImplant: '',
    hasAneurysmClip: '',
    hasFerromagneticForeignBody: '',
  },
});

export interface ScanPatient {
  date_of_birth: string | null;
  gender: string | null;
}

const ageInYears = (dateOfBirth: string | null, today: Date) => {
  const date = dateOfBirth ? parseISO(dateOfBirth) : null;
  return date && isValid(date) && date <= today ? differenceInYears(today, date) : null;
};

const IV_CONTRAST: ContrastProtocol[] = ['iv_contrast', 'iv_oral', 'triple_phase'];

/** Which questions this scan of this patient needs. An unknown age or sex means: ask. */
export function questionsFor(
  { modality, contrast }: Pick<PreScanAnswers, 'modality' | 'contrast'>,
  patient: ScanPatient,
  today = new Date()
) {
  const config = modality ? MODALITY_CONFIGS[modality] : null;
  const age = ageInYears(patient.date_of_birth, today);
  return {
    contrast: usesContrast(modality),
    pregnancy:
      !!config?.isIonizing &&
      patient.gender !== 'male' &&
      (age === null || (age >= 12 && age <= 55)),
    kidneys:
      !!config?.requiresRenalScreeningForContrast && !!contrast && IV_CONTRAST.includes(contrast),
    implants: !!config?.requiresFerromagneticScreening,
  };
}

const numberIn = (text: string) => {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null;
};

export interface PreScanCheck {
  /** Questions that are still open, in the order of the form. The scan waits for all of them. */
  open: string[];
  blockers: string[];
  warnings: string[];
  /** What to save. Null until the patient may be scanned. */
  record: ClearedAnswers | null;
}

export function checkPreScan(
  answers: PreScanAnswers,
  patient: ScanPatient,
  today = new Date()
): PreScanCheck {
  const ask = questionsFor(answers, patient, today);
  const { modality, pregnancy, implants } = answers;
  const contrast = ask.contrast ? answers.contrast : 'none';
  const egfr = numberIn(answers.egfr);
  const open = [
    !modality && 'type of scan',
    !!modality && !contrast && 'contrast',
    !answers.identityChecked && 'name and MRN',
    ask.pregnancy && !pregnancy && 'pregnancy',
    ask.kidneys && egfr === null && 'eGFR',
    ask.implants && Object.values(implants).includes('') && 'implants and metal',
  ].filter((question): question is string => !!question);
  if (!modality || !contrast) return { open, blockers: [], warnings: [], record: null };

  const age = ageInYears(patient.date_of_birth, today);
  const sex: ClearedAnswers['patientGender'] =
    patient.gender === 'male' || patient.gender === 'female' ? patient.gender : 'other';
  const checklist = {
    patientGender: sex,
    modality,
    contrastProtocol: contrast,
    ...(ask.pregnancy && {
      lmpDate: answers.lmpDate || undefined,
      pregnancyScreenResult:
        pregnancy === 'cannot_be_pregnant' ? ('not_pregnant' as const) : pregnancy || undefined,
    }),
    ...(ask.kidneys && {
      egfrValue: egfr ?? undefined,
      serumCreatinine: numberIn(answers.creatinine) ?? undefined,
    }),
    ...(ask.implants && {
      hasPacemaker: implants.hasPacemaker === 'yes',
      hasCochlearImplant: implants.hasCochlearImplant === 'yes',
      hasAneurysmClip: implants.hasAneurysmClip === 'yes',
      hasFerromagneticForeignBody: implants.hasFerromagneticForeignBody === 'yes',
    }),
  };
  const pregnancyIsOpen = ask.pregnancy && !pregnancy;
  const { blockers, warnings } = validatePreScanSafety({
    ...checklist,
    // An open question is asked, not reported as a danger. Everything else is checked already.
    patientGender: pregnancyIsOpen ? 'other' : checklist.patientGender,
    // The rules use the age only to decide whether to ask about pregnancy.
    patientAge: age ?? 0,
  });
  // The rules ask only a woman of a known age. This patient was asked for another reason.
  const knownToTheRules = age !== null && patient.gender === 'female';
  if (ask.pregnancy && pregnancy === 'pregnant' && !knownToTheRules) {
    blockers.push('The patient is or may be pregnant. Do not scan. Speak to the ordering doctor.');
  }
  return {
    open,
    blockers,
    warnings: ask.kidneys && egfr === null ? [] : warnings,
    record:
      open.length === 0 && blockers.length === 0
        ? { ...checklist, patientAge: age, pregnancyAnswer: pregnancy || undefined }
        : null,
  };
}
