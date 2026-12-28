import {
  IMAGING_CATEGORY,
  jsonRecord,
  withOrderNote,
  type LabOrder,
  type LabOrderUpdate,
} from '@/components/lab/labOrder';
import type { TablesInsert } from '@/integrations/supabase/types';
import type {
  AnatomicalRegion,
  ContrastProtocol,
  ImagingModality,
  PreScanSafetyChecklist,
} from '@/lib/clinical/radiologyWorkflowRules';

export const MODALITY_LABEL: Record<ImagingModality, string> = {
  xray: 'X-ray',
  ct: 'CT',
  mri: 'MRI',
  ultrasound: 'Ultrasound',
  mammography: 'Mammogram',
};

export const REGION_LABEL: Record<AnatomicalRegion, string> = {
  chest: 'Chest',
  abdomen_pelvis: 'Abdomen and pelvis',
  brain_head: 'Head and brain',
  spine_cervical: 'Neck spine (cervical)',
  spine_lumbar: 'Lower back spine (lumbar)',
  extremity_upper: 'Arm or hand',
  extremity_lower: 'Leg or foot',
  neck: 'Neck, soft tissue',
  cardiac: 'Heart',
};

export const CONTRAST_LABEL: Record<ContrastProtocol, string> = {
  none: 'No contrast',
  iv_contrast: 'IV contrast',
  oral_contrast: 'Oral contrast',
  iv_oral: 'IV and oral contrast',
  triple_phase: 'Three-phase or angiogram (IV contrast)',
};

/** The answers of a `ChoiceGroup` from a table of labels. */
export const optionsOf = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

export const SIDES = ['Left', 'Right', 'Both sides'] as const;
export type Side = (typeof SIDES)[number];

/** A side has to be named where the body has two of them. */
export const needsSide = (modality: ImagingModality | '', region: AnatomicalRegion | '') =>
  modality === 'mammography' || region === 'extremity_upper' || region === 'extremity_lower';

export const usesContrast = (modality: ImagingModality | '') =>
  modality === 'ct' || modality === 'mri';

export type PreliminaryRead = {
  impression: string;
  radiologistName: string;
  timestamp: string;
};

/** The answers as they were given, with the age and sex that were on the record at that moment. */
export type PreScanRecord = Omit<PreScanSafetyChecklist, 'patientAge'> & {
  patientAge: number | null;
  pregnancyAnswer?: string;
  clearedAt: string;
  clearedBy: string | null;
};

export type ClearedAnswers = Omit<PreScanRecord, 'clearedAt' | 'clearedBy'>;

export type ImagingDetails = {
  accession?: string;
  modality?: ImagingModality;
  anatomicalRegion?: AnatomicalRegion | null;
  laterality?: Side | null;
  contrastProtocol?: ContrastProtocol;
  clinicalIndication?: string;
  preScanSafety?: PreScanRecord;
  preliminaryRead?: PreliminaryRead;
  criticalFindingCode?: string | null;
  /** The clock for the read-back starts here, not when the study was ordered. */
  criticalFoundAt?: string | null;
  /** Where the images can be opened, if they are kept in another system. */
  studyLink?: string | null;
};

export type ImagingReport = {
  clinicalHistory: string;
  technique: string;
  comparison: string;
  findings: string;
  impression: string;
  doseDlp?: number | null;
  doseCtdiVol?: number | null;
  radiologistName: string;
  finalizedAt: string;
};

/** `lab_orders.results` of an imaging order. */
export const imagingOf = (order: Pick<LabOrder, 'results'>) =>
  jsonRecord(jsonRecord(order.results).imaging) as ImagingDetails;

export const reportOf = (order: Pick<LabOrder, 'results'>): ImagingReport | null => {
  const report = jsonRecord(jsonRecord(order.results).report);
  return report.impression ? (report as ImagingReport) : null;
};

export interface ImagingOrderDraft {
  patientId: string;
  modality: ImagingModality;
  /** Null for a mammogram, which has one region only. */
  anatomicalRegion: AnatomicalRegion | null;
  laterality: Side | null;
  contrastProtocol: ContrastProtocol;
  clinicalIndication: string;
  priority: 'normal' | 'urgent';
}

/** "CT abdomen and pelvis, IV contrast", "X-ray arm or hand, left". */
export function studyName({
  modality,
  anatomicalRegion,
  laterality,
  contrastProtocol,
}: Pick<
  ImagingOrderDraft,
  'modality' | 'anatomicalRegion' | 'laterality' | 'contrastProtocol'
>): string {
  const region = anatomicalRegion ? ` ${REGION_LABEL[anatomicalRegion].toLowerCase()}` : '';
  return [
    `${MODALITY_LABEL[modality]}${region}`,
    laterality?.toLowerCase(),
    contrastProtocol === 'none' ? null : CONTRAST_LABEL[contrastProtocol],
  ]
    .filter(Boolean)
    .join(', ');
}

export function imagingOrderInsert(
  draft: ImagingOrderDraft,
  { hospitalId, orderedBy, now = new Date() }: { hospitalId: string; orderedBy: string; now?: Date }
): TablesInsert<'lab_orders'> {
  const { patientId, priority, clinicalIndication, ...study } = draft;
  const imaging: ImagingDetails = {
    ...study,
    clinicalIndication: clinicalIndication.trim(),
    accession: `ACC-${draft.modality.toUpperCase()}-${now.getTime().toString(36).toUpperCase()}`,
  };
  return {
    hospital_id: hospitalId,
    patient_id: patientId,
    ordered_by: orderedBy,
    test_name: studyName(draft),
    test_category: IMAGING_CATEGORY,
    test_code: ['RAD', draft.modality, draft.anatomicalRegion]
      .filter(Boolean)
      .join('-')
      .toUpperCase(),
    priority,
    status: 'pending',
    results: { imaging },
  };
}

interface Step {
  /** The profile of whoever does this. */
  by: string | null;
  at?: Date;
}

const withImaging = (
  order: Pick<LabOrder, 'results' | 'result_notes'>,
  change: ImagingDetails
) => ({
  ...withOrderNote(order),
  imaging: { ...imagingOf(order), ...change },
});

export function safetyUpdate(
  order: Pick<LabOrder, 'results' | 'result_notes'>,
  checklist: ClearedAnswers,
  { by, at = new Date() }: Step
): LabOrderUpdate {
  return {
    status: 'in_progress',
    // Kept as well for a study that was ordered in a visit without these details.
    results: withImaging(order, {
      modality: checklist.modality,
      contrastProtocol: checklist.contrastProtocol,
      preScanSafety: { ...checklist, clearedAt: at.toISOString(), clearedBy: by },
    }),
  };
}

export interface Reading {
  impression: string;
  radiologistName: string;
  isCritical: boolean;
  criticalFindingCode: string | null;
  studyLink: string | null;
}

/** When the critical finding was first recorded. A later save must not restart the clock. */
const foundAt = (order: Pick<LabOrder, 'results'>, isCritical: boolean, at: Date) =>
  isCritical ? (imagingOf(order).criticalFoundAt ?? at.toISOString()) : null;

export function preliminaryUpdate(
  order: Pick<LabOrder, 'results' | 'result_notes'>,
  { impression, radiologistName, isCritical, criticalFindingCode, studyLink }: Reading,
  { at = new Date() }: Pick<Step, 'at'> = {}
): LabOrderUpdate {
  return {
    is_critical: isCritical,
    results: withImaging(order, {
      preliminaryRead: { impression, radiologistName, timestamp: at.toISOString() },
      criticalFindingCode: isCritical ? criticalFindingCode : null,
      criticalFoundAt: foundAt(order, isCritical, at),
      studyLink,
    }),
  };
}

export type FinalReport = Reading & Omit<ImagingReport, 'finalizedAt'>;

export function finalReportUpdate(
  order: Pick<LabOrder, 'results' | 'result_notes'>,
  { isCritical, criticalFindingCode, studyLink, ...sections }: FinalReport,
  { by, at = new Date() }: Step
): LabOrderUpdate {
  const report: ImagingReport = { ...sections, finalizedAt: at.toISOString() };
  return {
    status: 'completed',
    completed_at: at.toISOString(),
    processed_by: by,
    is_critical: isCritical,
    // What the doctor and the patient read. The parts are in `results.report`.
    result_notes: [
      `Impression: ${sections.impression}`,
      `Findings: ${sections.findings}`,
      `Reported by ${sections.radiologistName}`,
    ].join('\n\n'),
    results: {
      ...withImaging(order, {
        criticalFindingCode: isCritical ? criticalFindingCode : null,
        criticalFoundAt: foundAt(order, isCritical, at),
        studyLink,
      }),
      report,
    },
  };
}
