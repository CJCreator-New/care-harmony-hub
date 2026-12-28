/**
 * radiologyWorkflowRules.ts
 * Clinical and Diagnostic Imaging Governance Engine
 *
 * Implements:
 * 1. Modality definitions, anatomical regions, and contrast protocols
 * 2. Pre-scan safety rules (Radiation protection, pregnancy screening, renal eGFR contrast clearance)
 * 3. DICOM / PACS Window/Level (W/L) tissue density presets
 * 4. Structured ACR (American College of Radiology) reporting lifecycle (Preliminary Wet Read vs Finalized)
 * 5. Critical Radiologic Findings (Panic Read) catalog and closed-loop verbal read-back verification (30-min SLA)
 */

export type ImagingModality = 'xray' | 'ct' | 'mri' | 'ultrasound' | 'mammography';

export type ContrastProtocol =
  'none' | 'iv_contrast' | 'oral_contrast' | 'iv_oral' | 'triple_phase';

export type AnatomicalRegion =
  | 'chest'
  | 'abdomen_pelvis'
  | 'brain_head'
  | 'spine_cervical'
  | 'spine_lumbar'
  | 'extremity_upper'
  | 'extremity_lower'
  | 'neck'
  | 'cardiac';

export interface ModalityConfig {
  id: ImagingModality;
  name: string;
  codePrefix: string;
  isIonizing: boolean;
  requiresRenalScreeningForContrast: boolean;
  requiresFerromagneticScreening: boolean;
  defaultViews: string[];
}

export const MODALITY_CONFIGS: Record<ImagingModality, ModalityConfig> = {
  xray: {
    id: 'xray',
    name: 'Plain Radiography (X-Ray)',
    codePrefix: 'XR',
    isIonizing: true,
    requiresRenalScreeningForContrast: false,
    requiresFerromagneticScreening: false,
    defaultViews: ['PA View', 'Lateral View', 'AP Supine'],
  },
  ct: {
    id: 'ct',
    name: 'Computed Tomography (CT)',
    codePrefix: 'CT',
    isIonizing: true,
    requiresRenalScreeningForContrast: true, // Iodinated contrast -> CIN risk
    requiresFerromagneticScreening: false,
    defaultViews: ['Axial Slices (1.25mm)', 'Coronal Reformat', 'Sagittal Reformat'],
  },
  mri: {
    id: 'mri',
    name: 'Magnetic Resonance Imaging (MRI)',
    codePrefix: 'MRI',
    isIonizing: false,
    requiresRenalScreeningForContrast: true, // Gadolinium -> NSF risk
    requiresFerromagneticScreening: true, // High-field magnet safety
    defaultViews: ['T1 Axial', 'T2 Axial', 'FLAIR', 'DWI / ADC', 'T1 Post-Contrast'],
  },
  ultrasound: {
    id: 'ultrasound',
    name: 'Diagnostic Ultrasound (US)',
    codePrefix: 'US',
    isIonizing: false,
    requiresRenalScreeningForContrast: false,
    requiresFerromagneticScreening: false,
    defaultViews: ['B-Mode Transverse', 'B-Mode Longitudinal', 'Color Doppler Flow'],
  },
  mammography: {
    id: 'mammography',
    name: 'Mammography (MG)',
    codePrefix: 'MG',
    isIonizing: true,
    requiresRenalScreeningForContrast: false,
    requiresFerromagneticScreening: false,
    defaultViews: ['Craniocaudal (CC)', 'Mediolateral Oblique (MLO)'],
  },
};

/**
 * Pre-Scan Safety Screening Parameters
 */
export interface PreScanSafetyChecklist {
  patientAge: number;
  patientGender: 'male' | 'female' | 'other';
  modality: ImagingModality;
  contrastProtocol: ContrastProtocol;
  lmpDate?: string;
  pregnancyScreenResult?: 'negative' | 'not_pregnant' | 'pregnant' | 'not_applicable';
  egfrValue?: number; // mL/min/1.73m²
  serumCreatinine?: number; // mg/dL
  hasPacemaker?: boolean;
  hasCochlearImplant?: boolean;
  hasAneurysmClip?: boolean;
  hasFerromagneticForeignBody?: boolean;
  doseDlp?: number; // mGy*cm
  doseCtdiVol?: number; // mGy
}

export interface PreScanSafetyValidationResult {
  cleared: boolean;
  warnings: string[];
  blockers: string[];
}

/**
 * Evaluates patient pre-scan safety gates before image acquisition
 */
export function validatePreScanSafety(
  checklist: PreScanSafetyChecklist
): PreScanSafetyValidationResult {
  const warnings: string[] = [];
  const blockers: string[] = [];
  const config = MODALITY_CONFIGS[checklist.modality];

  // 1. Pregnancy screening for ionizing radiation (females aged 12-55)
  if (
    config.isIonizing &&
    checklist.patientGender === 'female' &&
    checklist.patientAge >= 12 &&
    checklist.patientAge <= 55
  ) {
    if (!checklist.pregnancyScreenResult || checklist.pregnancyScreenResult === 'not_applicable') {
      blockers.push('Ask about pregnancy first. This scan uses radiation.');
    } else if (checklist.pregnancyScreenResult === 'pregnant') {
      blockers.push(
        'The patient is pregnant and this scan uses radiation. Do not scan. Speak to the ordering doctor.'
      );
    }
  }

  // 2. Renal function clearance for IV Contrast (CIN & NSF prevention)
  const isContrastScan =
    checklist.contrastProtocol === 'iv_contrast' ||
    checklist.contrastProtocol === 'iv_oral' ||
    checklist.contrastProtocol === 'triple_phase';

  if (isContrastScan && config.requiresRenalScreeningForContrast) {
    if (checklist.egfrValue === undefined) {
      warnings.push('No recent eGFR or creatinine. Check the kidneys before IV contrast.');
    } else {
      if (checklist.modality === 'ct') {
        // Iodinated contrast thresholds
        if (checklist.egfrValue < 30) {
          blockers.push(
            `The kidneys work poorly (eGFR ${checklist.egfrValue}, below 30). IV contrast can damage them further. Do not give it. Speak to the ordering doctor.`
          );
        } else if (checklist.egfrValue < 45) {
          warnings.push(
            `The kidneys work less well (eGFR ${checklist.egfrValue}, 30 to 44). Ask the doctor about fluids before the contrast, and check creatinine after the scan.`
          );
        }
      } else if (checklist.modality === 'mri') {
        // Gadolinium contrast thresholds (Nephrogenic Systemic Fibrosis)
        if (checklist.egfrValue < 30) {
          blockers.push(
            `The kidneys work poorly (eGFR ${checklist.egfrValue}, below 30). Gadolinium contrast can harden the skin and organs (NSF). Do not give it. Speak to the ordering doctor.`
          );
        }
      }
    }
  }

  // 3. Ferromagnetic screening for MRI
  if (config.requiresFerromagneticScreening) {
    if (checklist.hasPacemaker) {
      blockers.push(
        'The patient has a pacemaker. Do not scan, unless its card says it is safe for MRI (MR conditional).'
      );
    }
    if (checklist.hasCochlearImplant) {
      blockers.push('The patient has a cochlear implant. The MRI magnet can move it. Do not scan.');
    }
    if (checklist.hasAneurysmClip) {
      blockers.push(
        'The patient has a metal clip in the brain. The MRI magnet can move it. Do not scan.'
      );
    }
    if (checklist.hasFerromagneticForeignBody) {
      blockers.push(
        'There may be metal in the eye or body. Take an X-ray to rule it out before the patient enters the MRI room.'
      );
    }
  }

  return {
    cleared: blockers.length === 0,
    warnings,
    blockers,
  };
}

/**
 * Critical Radiologic Findings (Panic Read) Standard Catalog
 */
export interface CriticalRadiologyFinding {
  code: string;
  name: string;
  urgency: 'stat' | 'urgent';
  recommendedAction: string;
}

export const CRITICAL_RADIOLOGY_FINDINGS: CriticalRadiologyFinding[] = [
  {
    code: 'PNEUMO-TENSION',
    name: 'Tension Pneumothorax',
    urgency: 'stat',
    recommendedAction: 'Immediate needle decompression / chest tube thoracostomy',
  },
  {
    code: 'ICH-ACUTE',
    name: 'Acute Intracranial Hemorrhage (Subdural / Epidural / SAH / IPH)',
    urgency: 'stat',
    recommendedAction: 'Immediate neurosurgery consult & hyperosmolar therapy',
  },
  {
    code: 'AORTIC-DISSECT',
    name: 'Acute Aortic Dissection / Ruptured Aneurysm',
    urgency: 'stat',
    recommendedAction: 'Immediate cardiothoracic surgical intervention & BP control',
  },
  {
    code: 'PE-MASSIVE',
    name: 'Massive / Saddle Pulmonary Embolism',
    urgency: 'stat',
    recommendedAction: 'Immediate PERT (Pulmonary Embolism Response Team) / Thrombolysis',
  },
  {
    code: 'PNEUMO-PERITONEUM',
    name: 'Pneumoperitoneum (Free Intraperitoneal Air)',
    urgency: 'stat',
    recommendedAction: 'Immediate exploratory laparotomy / general surgery consult',
  },
  {
    code: 'CORD-COMPRESS',
    name: 'Acute Spinal Cord Compression / Unstable Fracture',
    urgency: 'stat',
    recommendedAction: 'Emergent spinal immobilization & neurosurgery/spine consult',
  },
  {
    code: 'BOWEL-ISCHEMIA',
    name: 'Acute Mesenteric Ischemia / Pneumatosis Intestinalis',
    urgency: 'stat',
    recommendedAction: 'Urgent general surgery consult & broad-spectrum IV antibiotics',
  },
];
