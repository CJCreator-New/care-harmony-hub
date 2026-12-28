import { differenceInYears, parseISO } from 'date-fns';
import { evaluateVitalSigns, type ConsciousnessLevel } from '@/modules/vital-signs';
import type { TablesInsert } from '@/integrations/supabase/types';
import type { VitalKey } from './VitalField';

/** The readings, in the order they are taken at the bedside, with their `vital_signs` column. */
export const READINGS = [
  { column: 'blood_pressure_systolic', vital: 'bloodPressureSystolic' },
  { column: 'blood_pressure_diastolic', vital: 'bloodPressureDiastolic' },
  { column: 'heart_rate', vital: 'heartRate' },
  { column: 'oxygen_saturation', vital: 'oxygenSaturation' },
  { column: 'temperature', vital: 'temperature' },
  { column: 'respiratory_rate', vital: 'respiratoryRate' },
  { column: 'pain_level', vital: 'painScale' },
  { column: 'weight', vital: 'weightKg' },
  { column: 'height', vital: 'heightCm' },
] as const satisfies { column: string; vital: VitalKey }[];

export type ReadingColumn = (typeof READINGS)[number]['column'];

/** What the nurse typed. Empty always means "not taken": nothing here is preset. */
export interface VitalsEntry extends Record<ReadingColumn, string> {
  onOxygen: '' | 'yes' | 'no';
  consciousness: '' | ConsciousnessLevel;
}

export const EMPTY_VITALS: VitalsEntry = {
  blood_pressure_systolic: '',
  blood_pressure_diastolic: '',
  heart_rate: '',
  oxygen_saturation: '',
  temperature: '',
  respiratory_rate: '',
  pain_level: '',
  weight: '',
  height: '',
  onOxygen: '',
  consciousness: '',
};

export const CONSCIOUSNESS_LABEL: Record<ConsciousnessLevel, string> = {
  alert: 'Alert',
  confusion: 'New confusion',
  voice: 'Responds to voice',
  pain: 'Responds to pain',
  unresponsive: 'Unresponsive',
};

const RISK_LABEL = {
  low: 'low risk',
  low_medium: 'low to medium risk',
  medium: 'medium risk',
  high: 'high risk',
} as const;

/** NEWS2 starts at 16. Under that age its limits, and the adult ranges, are wrong. */
export const NEWS2_MIN_AGE = 16;
/** From here NEWS2 asks for an urgent review by a doctor, so the doctor is told. */
const NEWS2_TELL_DOCTOR = 5;

const NEWS2_NAMES: Record<string, string> = {
  respiratoryRate: 'respiratory rate',
  oxygenSaturation: 'SpO2',
  supplementalOxygen: 'oxygen or room air',
  bloodPressureSystolic: 'systolic BP',
  heartRate: 'heart rate',
  consciousness: 'alertness',
  temperature: 'temperature',
};

export interface VitalsAssessment {
  /** Under 16. False when the date of birth is not known: adult limits then warn more, not less. */
  isChild: boolean;
  /** By `VitalKey`, plus `bloodPressure` for the pair. */
  errors: Record<string, string>;
  isValid: boolean;
  /** Something was measured or observed. */
  hasReading: boolean;
  /** One of the five signs was measured. Weight, height or pain alone is not enough for prep. */
  hasVitalSign: boolean;
  bmi: number | null;
  /** Absent for a child, and until one of its readings is there. */
  news2: {
    score: number;
    risk: string;
    advice: string;
    /** The parts not recorded. The score can then only be higher. */
    missing: string[];
  } | null;
  /** Why the doctor must be told now. Empty when nothing is critical. */
  critical: string[];
}

/** An impossible number is an error to correct, not a sign to score or to call a doctor about. */
function withoutImpossible(entry: VitalsEntry, errors: Record<string, string>): VitalsEntry {
  const kept = { ...entry };
  for (const { column, vital } of READINGS) {
    const isPressure = column.startsWith('blood_pressure');
    if (errors[vital] || (isPressure && errors.bloodPressure)) kept[column] = '';
  }
  return kept;
}

const evaluate = (entry: VitalsEntry) =>
  evaluateVitalSigns({
    temperatureUnit: 'celsius',
    temperature: entry.temperature,
    oxygenSaturation: entry.oxygen_saturation,
    heartRate: entry.heart_rate,
    bloodPressureSystolic: entry.blood_pressure_systolic,
    bloodPressureDiastolic: entry.blood_pressure_diastolic,
    respiratoryRate: entry.respiratory_rate,
    painScale: entry.pain_level,
    weightKg: entry.weight,
    heightCm: entry.height,
    ...(entry.onOxygen && { supplementalOxygen: entry.onOxygen === 'yes' }),
    ...(entry.consciousness && { consciousness: entry.consciousness }),
  });

export function assessVitals(typed: VitalsEntry, dateOfBirth?: string | null): VitalsAssessment {
  const age = dateOfBirth ? differenceInYears(new Date(), parseISO(dateOfBirth)) : NaN;
  const isChild = age < NEWS2_MIN_AGE; // An unreadable date is NaN, so not a child.

  const { validationErrors: errors, isValid } = evaluate(typed);
  const entry = withoutImpossible(typed, errors);
  const all = evaluate(entry);

  const hasVitalSign = [
    entry.temperature,
    entry.oxygen_saturation,
    entry.heart_rate,
    entry.blood_pressure_systolic,
    entry.respiratory_rate,
  ].some(Boolean);
  const news2 =
    !isChild && (hasVitalSign || entry.consciousness)
      ? {
          score: all.news2.totalScore,
          risk: RISK_LABEL[all.news2.riskLevel],
          advice: all.news2.riskLevel === 'low' ? '' : all.news2.clinicalResponse,
          missing: all.missingParameters.map((name) => NEWS2_NAMES[name]),
        }
      : null;

  // The limits for heart rate, breathing and blood pressure are for adults. Temperature, SpO2 and
  // alertness count at any age.
  const anyAge: VitalsEntry = {
    ...EMPTY_VITALS,
    temperature: entry.temperature,
    oxygen_saturation: entry.oxygen_saturation,
    consciousness: entry.consciousness,
  };
  const flags = (isChild ? evaluate(anyAge) : all).criticalAlert.criticalFlags;
  const critical = [...flags];
  if (news2 && news2.score >= NEWS2_TELL_DOCTOR)
    critical.push(`NEWS2 ${news2.missing.length > 0 ? 'at least ' : ''}${news2.score}`);

  return {
    isChild,
    errors,
    isValid,
    hasReading: !!typed.consciousness || READINGS.some(({ column }) => typed[column].trim() !== ''),
    hasVitalSign,
    bmi: all.normalized.bmi,
    news2,
    critical,
  };
}

/** NEWS2 as one line, always with what is missing. */
export const news2Line = ({ score, risk, missing }: NonNullable<VitalsAssessment['news2']>) =>
  missing.length === 0
    ? `NEWS2 ${score}, ${risk}`
    : `NEWS2 at least ${score}. Not recorded: ${missing.join(', ')}`;

const number = (value: string, decimals: 0 | 1): number | null => {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return null;
  return decimals === 0 ? Math.round(parsed) : Math.round(parsed * 10) / 10;
};

/**
 * The `vital_signs` row. A reading that was not taken is null, never 0. Oxygen, alertness and
 * NEWS2 have no column, so they go first in the notes, where the doctor reads them.
 */
export function vitalSignsRow(
  entry: VitalsEntry,
  assessment: VitalsAssessment,
  about: {
    id: string;
    patientId: string;
    hospitalId: string;
    recordedBy: string;
    consultationId?: string;
    note?: string;
  }
): TablesInsert<'vital_signs'> {
  const notes = [
    entry.onOxygen && (entry.onOxygen === 'yes' ? 'On oxygen' : 'On room air'),
    entry.consciousness && `Alertness: ${CONSCIOUSNESS_LABEL[entry.consciousness].toLowerCase()}`,
    assessment.news2 && news2Line(assessment.news2),
    about.note?.trim(),
  ].filter(Boolean);

  return {
    id: about.id,
    patient_id: about.patientId,
    hospital_id: about.hospitalId,
    recorded_by: about.recordedBy,
    ...(about.consultationId ? { consultation_id: about.consultationId } : {}),
    blood_pressure_systolic: number(entry.blood_pressure_systolic, 0),
    blood_pressure_diastolic: number(entry.blood_pressure_diastolic, 0),
    heart_rate: number(entry.heart_rate, 0),
    oxygen_saturation: number(entry.oxygen_saturation, 0),
    respiratory_rate: number(entry.respiratory_rate, 0),
    pain_level: number(entry.pain_level, 0),
    temperature: number(entry.temperature, 1),
    weight: number(entry.weight, 1),
    height: number(entry.height, 1),
    bmi: assessment.bmi,
    notes: notes.length > 0 ? notes.join('. ') : null,
  };
}
