import type { Json, Tables, TablesUpdate } from '@/integrations/supabase/types';
import { readBackRecorded } from '@/lib/clinical/criticalResultSafeguard';
import { byUrgencyThenAge } from './priorityOrder';

export type LabOrder = Tables<'lab_orders'>;
export type LabOrderUpdate = TablesUpdate<'lab_orders'>;
export type LabPriority = 'normal' | 'high' | 'urgent';

/** Imaging orders are in the same table and have a page of their own. */
export const IMAGING_CATEGORY = 'Radiology';
/** The database filter for blood tests and other samples. */
export const NOT_IMAGING = `test_category.is.null,test_category.neq.${IMAGING_CATEGORY}`;

/** "BT/CT" is a clotting test, so CT counts only with a part of the body or the word scan. */
const IMAGING_TEST =
  /x.?ray|ultra.?sound|\busg\b|\bmri\b|mammogra|doppler|\bct\b.*(scan|head|brain|chest|thorax|abdom|pelvi|spine|neck|angio|kub|pns)/i;

/** A scan that was ordered by name only, for example in a visit note, belongs to radiology. */
export const categoryFor = (testName: string) =>
  IMAGING_TEST.test(testName) ? IMAGING_CATEGORY : null;

export const COLLECTED_STATUSES = ['sample_collected', 'in_progress'];
export const OPEN_STATUSES = ['pending', ...COLLECTED_STATUSES];
/** The doctor should have read a critical result back within this time. */
export const READ_BACK_MINUTES = 30;

export type Accession = {
  barcode?: string;
  specimenType?: string;
  containerType?: string;
  collectionSite?: string | null;
  collectedAt?: string;
  collectedBy?: string | null;
};

export type SampleRejection = {
  reasonCode: string;
  reasonLabel: string;
  note: string | null;
  /** Barcode of the sample that could not be used. */
  barcode: string | null;
  redraw: boolean;
  rejectedAt: string;
  rejectedBy: string | null;
};

export type ReadBack = {
  clinicianName: string;
  clinicianRole: string;
  communicationChannel: string;
  notes: string | null;
};

/** What the laboratory keeps in `lab_orders.results`, next to anything other screens put there. */
export type LabResults = {
  accession?: Accession;
  rejections?: SampleRejection[];
  /** What the doctor wrote on the order. The report takes its place in `result_notes`. */
  orderNote?: string;
  rawValues?: Record<string, string>;
  hasCriticalPanic?: boolean;
  criticalSummary?: string | null;
  acknowledgment?: ReadBack & {
    verbalReadBackConfirmed: true;
    acknowledgedAt: string;
    acknowledgedBy: string | null;
  };
};

export const jsonRecord = (value: Json | null | undefined): Record<string, Json | undefined> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export const labResults = (order: Pick<LabOrder, 'results'>) =>
  jsonRecord(order.results) as LabResults;

type Dated = Pick<LabOrder, 'completed_at' | 'updated_at' | 'results'>;

/** A critical result that no clinician has read back yet. */
export const needsReadBack = (order: Pick<LabOrder, 'is_critical' | 'status' | 'results'>) =>
  !!order.is_critical && order.status !== 'cancelled' && !readBackRecorded(order.results);

/** When the result was known. A critical imaging finding is known before the final report. */
export const resultTime = (order: Dated) => {
  const found = jsonRecord(jsonRecord(order.results).imaging).criticalFoundAt;
  return Date.parse(typeof found === 'string' ? found : (order.completed_at ?? order.updated_at));
};

export const minutesSinceResult = (order: Dated, now = Date.now()) =>
  Math.max(0, Math.floor((now - resultTime(order)) / 60_000));

/** "12 min", "2 h 5 min". */
export const inMinutes = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;

type Sortable = Pick<
  LabOrder,
  'is_critical' | 'status' | 'results' | 'priority' | 'created_at' | 'completed_at' | 'updated_at'
>;

const stage = (order: Sortable) =>
  needsReadBack(order) ? 0 : OPEN_STATUSES.includes(order.status) ? 1 : 2;

/**
 * What to do first: critical results nobody has read back (oldest first), then open orders by
 * urgency and age, then finished orders with the newest first.
 */
export function byWhatToDoFirst(a: Sortable, b: Sortable): number {
  const sameStage = stage(a);
  if (sameStage !== stage(b)) return sameStage - stage(b);
  if (sameStage === 1) return byUrgencyThenAge(a, b);
  return sameStage === 0 ? resultTime(a) - resultTime(b) : resultTime(b) - resultTime(a);
}

interface Sample {
  specimen: string;
  container: string;
}

export const SPECIMENS = [
  'Venous blood',
  'Arterial blood',
  'Capillary blood',
  'Urine',
  '24-hour urine',
  'Stool',
  'Sputum',
  'Swab',
  'CSF',
  'Tissue',
  'Other fluid',
];

export const CONTAINERS = [
  'Lavender (K2 EDTA)',
  'Gold (SST Gel Separator)',
  'Light Blue (Sodium Citrate 3.2%)',
  'Green (Lithium Heparin)',
  'Grey (Sodium Fluoride)',
  'Red (No additive / plain)',
  'Blood gas syringe (heparinised)',
  'Blood culture bottles',
  'Sterile container',
  '24-hour urine bottle',
  'Swab in transport medium',
];

const [EDTA, SERUM_GEL, CITRATE, HEPARIN, FLUORIDE] = CONTAINERS;

const venous = (container: string): Sample => ({ specimen: 'Venous blood', container });
const sterile = (specimen: string): Sample => ({ specimen, container: 'Sterile container' });

/** First match wins, so what the test is taken from comes before what is measured in it. */
const SAMPLE_BY_TEST: [RegExp, Sample][] = [
  [/\bvbg\b|venous blood gas/, venous('Blood gas syringe (heparinised)')],
  [
    /\babg\b|blood gas/,
    { specimen: 'Arterial blood', container: 'Blood gas syringe (heparinised)' },
  ],
  [/blood culture/, venous('Blood culture bottles')],
  [
    /24.?(h|hr|hour).*urin|urin.*24.?(h|hr|hour)/,
    { specimen: '24-hour urine', container: '24-hour urine bottle' },
  ],
  [/urin/, sterile('Urine')],
  [/stool|faec|fecal|occult blood/, sterile('Stool')],
  [/sputum/, sterile('Sputum')],
  [/\bcsf\b|cerebrospinal/, sterile('CSF')],
  [
    /swab|covid|influenza|respiratory viral/,
    {
      specimen: 'Swab',
      container: 'Swab in transport medium',
    },
  ],
  [/hba1c|glycated|glycosylated|\besr\b|blood group|cross.?match|coombs/, venous(EDTA)],
  [/metabolic|electrolyte/, venous(SERUM_GEL)],
  [/glucose|blood sugar|\b(fbs|ppbs|rbs)\b|lactate/, venous(FLUORIDE)],
  [/\bcbc\b|blood count|ha?emoglobin|platelet|\bwbc\b/, venous(EDTA)],
  [/\b(pt|inr|aptt|ptt)\b|prothrombin|coag|d.?dimer|fibrinogen/, venous(CITRATE)],
  [/troponin|\bbnp\b|\bck.?mb\b/, venous(HEPARIN)],
  [
    /\b(lft|kft|rft|tsh|ft?3|ft?4|crp|psa|hiv|hbsag|hcv|alt|ast|b12|iron|urea)\b|liver|renal function|thyroid|lipid|cholesterol|creatinine|potassium|sodium|bilirubin|calcium|uric acid|vitamin|ferritin|amylase|lipase|albumin|dengue|widal/,
    venous(SERUM_GEL),
  ],
];

/** The tube a test is taken in. Null when the name does not say: then a person chooses. */
export function sampleFor(testName: string): Sample | null {
  const name = testName.toLowerCase();
  return SAMPLE_BY_TEST.find(([test]) => test.test(name))?.[1] ?? null;
}

/** The doctor's own note is on the order until the lab writes there, so it moves along. */
export function withOrderNote(
  order: Pick<LabOrder, 'results' | 'result_notes'>
): Record<string, Json | undefined> {
  const orderNote = labResults(order).orderNote ?? order.result_notes?.trim();
  return { ...jsonRecord(order.results), ...(orderNote ? { orderNote } : {}) };
}

/** What the doctor wrote for the laboratory, before and after the result is in. */
export const orderNoteOf = (order: Pick<LabOrder, 'results' | 'result_notes' | 'status'>) =>
  labResults(order).orderNote ?? (OPEN_STATUSES.includes(order.status) ? order.result_notes : null);

interface Step {
  /** The profile of whoever does this. */
  by: string | null;
  at?: Date;
}

export function collectionUpdate(
  order: Pick<LabOrder, 'results'>,
  sample: { specimenType: string; containerType: string; barcode: string; collectionSite: string },
  { by, at = new Date() }: Step
): LabOrderUpdate {
  const accession: Accession = {
    barcode: sample.barcode.trim(),
    specimenType: sample.specimenType,
    containerType: sample.containerType,
    collectionSite: sample.collectionSite.trim() || null,
    collectedAt: at.toISOString(),
    collectedBy: by,
  };
  return {
    status: 'sample_collected',
    collected_by: by,
    collected_at: at.toISOString(),
    specimen_type: sample.specimenType,
    results: { ...jsonRecord(order.results), accession },
  };
}

export interface Rejection {
  reasonCode: string;
  reasonLabel: string;
  note: string;
  /** Priority of the new sample. Null when no new sample is wanted: the order is then cancelled. */
  redraw: LabPriority | null;
}

/**
 * One change that rejects the sample and asks for a new one: the same order goes back to
 * "to collect". Nothing can fail in between, the visit and the ordering doctor stay on it, and
 * the database lets a lab technician do it. A second order could only be made by a doctor.
 */
export function rejectionUpdate(
  order: Pick<LabOrder, 'results' | 'result_notes' | 'priority'>,
  { reasonCode, reasonLabel, note, redraw }: Rejection,
  { by, at = new Date() }: Step
): LabOrderUpdate {
  const { accession, rejections } = labResults(order);
  const rejection: SampleRejection = {
    reasonCode,
    reasonLabel,
    note: note.trim() || null,
    barcode: accession?.barcode ?? null,
    redraw: redraw !== null,
    rejectedAt: at.toISOString(),
    rejectedBy: by,
  };
  const { accession: _unusable, ...kept } = withOrderNote(order);
  const history: Json = [...(rejections ?? []), rejection];
  const reason = [`Sample rejected: ${reasonLabel}.`, note.trim()].filter(Boolean).join(' ');
  return redraw
    ? {
        status: 'pending',
        priority: order.priority === 'emergency' ? 'emergency' : redraw,
        collected_by: null,
        collected_at: null,
        processed_by: null,
        specimen_type: null,
        collection_notes: reason,
        results: { ...kept, rejections: history },
      }
    : {
        status: 'cancelled',
        processed_by: by,
        result_notes: reason,
        results: { ...kept, accession, rejections: history },
      };
}

export interface EnteredResult {
  rawValues: Record<string, string>;
  report: string;
  isCritical: boolean;
  criticalSummary?: string;
}

export function resultUpdate(
  order: Pick<LabOrder, 'results' | 'result_notes'>,
  { rawValues, report, isCritical, criticalSummary }: EnteredResult,
  { by, at = new Date() }: Step
): LabOrderUpdate {
  return {
    status: 'completed',
    completed_at: at.toISOString(),
    processed_by: by,
    result_notes: report.trim(),
    is_critical: isCritical,
    // Set only once somebody is known to have been told.
    critical_notified: false,
    critical_notified_at: null,
    results: {
      ...withOrderNote(order),
      rawValues,
      hasCriticalPanic: isCritical,
      criticalSummary: criticalSummary ?? null,
    },
  };
}

export function readBackUpdate(
  order: Pick<LabOrder, 'results' | 'critical_notified_at'>,
  readBack: ReadBack,
  { by, at = new Date() }: Step
): LabOrderUpdate {
  const acknowledgment: LabResults['acknowledgment'] = {
    ...readBack,
    verbalReadBackConfirmed: true,
    acknowledgedAt: at.toISOString(),
    acknowledgedBy: by,
  };
  return {
    critical_notified: true,
    critical_notified_at: order.critical_notified_at ?? at.toISOString(),
    results: { ...jsonRecord(order.results), acknowledgment },
  };
}
