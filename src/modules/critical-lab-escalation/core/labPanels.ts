/**
 * Normal ranges and critical limits for the common blood panels. The server grades with the same
 * numbers unless the hospital has set its own (`supabase/functions/_shared/criticalLabEscalation.ts`).
 */

/**
 * A reference range that applies only to some patients (CLIN-16). Fields left
 * undefined keep the parameter's base value. Age is in years: `minAgeYears`
 * inclusive, `maxAgeYears` exclusive.
 */
export interface DemographicRange {
  readonly sex?: 'M' | 'F';
  readonly minAgeYears?: number;
  readonly maxAgeYears?: number;
  readonly normalMin?: number;
  readonly normalMax?: number;
  readonly criticalLow?: number;
  readonly criticalHigh?: number;
}

/** Patient facts that select a reference range. Missing facts select the base (unisex, adult-agnostic) range. */
export interface LabPatientContext {
  readonly ageYears?: number | null;
  readonly sex?: string | null;
}

export interface LabParameterDefinition {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly normalMin: number;
  readonly normalMax: number;
  readonly criticalLow?: number;
  readonly criticalHigh?: number;
  readonly demographicRanges?: readonly DemographicRange[];
}

export interface LabPanelDefinition {
  readonly panelId: string;
  readonly panelName: string;
  readonly category: string;
  readonly parameters: readonly LabParameterDefinition[];
}

export type ParameterEvaluationStatus =
  'normal' | 'low' | 'high' | 'critical_low' | 'critical_high';

export interface ParameterEvaluationResult {
  readonly parameterId: string;
  readonly name: string;
  readonly value: number;
  readonly unit: string;
  readonly status: ParameterEvaluationStatus;
  readonly isCritical: boolean;
  readonly referenceRange: string;
}

export interface PanelEvaluationResult {
  readonly panelName: string;
  readonly results: readonly ParameterEvaluationResult[];
  readonly hasCriticalPanic: boolean;
  /** "Potassium (K+) 6.8 mmol/L". Empty when nothing is critical. */
  readonly criticalSummary: string;
  /** One line for each value, as the doctor and the patient read it. */
  readonly formattedReport: string;
}

export const STANDARD_LAB_PANELS: Record<string, LabPanelDefinition> = {
  cbc: {
    panelId: 'cbc',
    panelName: 'Complete Blood Count (CBC)',
    category: 'Hematology',
    parameters: [
      {
        id: 'hgb',
        name: 'Hemoglobin (Hb)',
        unit: 'g/dL',
        normalMin: 12.0,
        normalMax: 17.5,
        criticalLow: 7.0,
        criticalHigh: 20.0,
        demographicRanges: [
          // Neonates (first month) have physiologically high haemoglobin.
          { maxAgeYears: 0.08, normalMin: 13.5, normalMax: 21.5, criticalHigh: 25.0 },
          { sex: 'M', minAgeYears: 18, normalMin: 13.5, normalMax: 17.5 },
          { sex: 'F', minAgeYears: 18, normalMin: 12.0, normalMax: 15.5 },
        ],
      },
      {
        id: 'wbc',
        name: 'White Blood Cells (WBC)',
        unit: 'x10^3/µL',
        normalMin: 4.0,
        normalMax: 11.0,
        criticalLow: 2.0,
        criticalHigh: 30.0,
      },
      {
        id: 'plt',
        name: 'Platelet Count',
        unit: 'x10^3/µL',
        normalMin: 150,
        normalMax: 450,
        criticalLow: 20,
        criticalHigh: 1000,
      },
      {
        id: 'hct',
        name: 'Hematocrit (Hct)',
        unit: '%',
        normalMin: 36.0,
        normalMax: 50.0,
        criticalLow: 20.0,
        criticalHigh: 60.0,
      },
    ],
  },
  bmp: {
    panelId: 'bmp',
    panelName: 'Basic Metabolic Panel (BMP)',
    category: 'Biochemistry',
    parameters: [
      {
        id: 'k',
        name: 'Potassium (K+)',
        unit: 'mmol/L',
        normalMin: 3.5,
        normalMax: 5.1,
        criticalLow: 2.8,
        criticalHigh: 6.2,
        // Neonatal potassium runs higher than the adult panic value (CLIN-16).
        demographicRanges: [
          { maxAgeYears: 0.08, normalMin: 3.0, normalMax: 6.0, criticalHigh: 7.0 },
        ],
      },
      {
        id: 'na',
        name: 'Sodium (Na+)',
        unit: 'mmol/L',
        normalMin: 135,
        normalMax: 145,
        criticalLow: 120,
        criticalHigh: 160,
      },
      {
        id: 'glu',
        name: 'Glucose (Fasting/Random)',
        unit: 'mg/dL',
        normalMin: 70,
        normalMax: 105,
        criticalLow: 45,
        criticalHigh: 450,
      },
      {
        id: 'cr',
        name: 'Serum Creatinine',
        unit: 'mg/dL',
        normalMin: 0.6,
        normalMax: 1.2,
        criticalHigh: 5.0,
      },
      {
        id: 'bun',
        name: 'Blood Urea Nitrogen (BUN)',
        unit: 'mg/dL',
        normalMin: 7,
        normalMax: 20,
        criticalHigh: 80,
      },
      {
        id: 'ca',
        name: 'Total Calcium',
        unit: 'mg/dL',
        normalMin: 8.5,
        normalMax: 10.5,
        criticalLow: 6.5,
        criticalHigh: 13.0,
      },
    ],
  },
  cardiac: {
    panelId: 'cardiac',
    panelName: 'Cardiac Biomarkers Panel',
    category: 'Biochemistry',
    parameters: [
      {
        id: 'trop',
        name: 'Troponin I (High-Sensitivity)',
        unit: 'ng/mL',
        normalMin: 0.0,
        normalMax: 0.04,
        criticalHigh: 0.4,
      },
      {
        id: 'ckmb',
        name: 'Creatine Kinase-MB',
        unit: 'ng/mL',
        normalMin: 0.0,
        normalMax: 5.0,
        criticalHigh: 25.0,
      },
      {
        id: 'bnp',
        name: 'NT-proBNP',
        unit: 'pg/mL',
        normalMin: 0,
        normalMax: 125,
        criticalHigh: 900,
      },
    ],
  },
  coag: {
    panelId: 'coag',
    panelName: 'Coagulation Profile',
    category: 'Hematology',
    parameters: [
      {
        id: 'inr',
        name: 'Prothrombin Time / INR',
        unit: 'INR',
        normalMin: 0.8,
        normalMax: 1.2,
        criticalHigh: 5.0,
      },
      {
        id: 'aptt',
        name: 'Activated Partial Thromboplastin (aPTT)',
        unit: 'seconds',
        normalMin: 25,
        normalMax: 35,
        criticalHigh: 100,
      },
    ],
  },
  lft: {
    panelId: 'lft',
    panelName: 'Liver Function Panel (LFT)',
    category: 'Biochemistry',
    parameters: [
      {
        id: 'alt',
        name: 'ALT (Alanine Aminotransferase)',
        unit: 'U/L',
        normalMin: 7,
        normalMax: 56,
        criticalHigh: 1000,
      },
      {
        id: 'ast',
        name: 'AST (Aspartate Aminotransferase)',
        unit: 'U/L',
        normalMin: 10,
        normalMax: 40,
        criticalHigh: 1000,
      },
      {
        id: 'bili',
        name: 'Total Bilirubin',
        unit: 'mg/dL',
        normalMin: 0.2,
        normalMax: 1.2,
        criticalHigh: 15.0,
      },
      { id: 'alp', name: 'Alkaline Phosphatase', unit: 'U/L', normalMin: 44, normalMax: 147 },
    ],
  },
};

/**
 * True when `term` occurs in `text` as a whole word or phrase. Substring matching
 * mapped "Fasting Lipid Profile" to LFT ("ast") and "PTH" to coagulation ("pt") (CLIN-16).
 */
function hasTerm(text: string, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text);
}

const PANEL_TERMS: ReadonlyArray<{ panel: LabPanelDefinition; terms: readonly string[] }> = [
  {
    panel: STANDARD_LAB_PANELS.cbc,
    terms: ['cbc', 'blood count', 'hemoglobin', 'haemoglobin', 'haemogram', 'hb', 'platelet'],
  },
  {
    panel: STANDARD_LAB_PANELS.bmp,
    terms: [
      'bmp',
      'metabolic',
      'electrolyte',
      'electrolytes',
      'potassium',
      'sodium',
      'calcium',
      'glucose',
      'blood sugar',
      'fbs',
      'ppbs',
      'rbs',
      'creatinine',
      'urea',
      'kft',
      'rft',
      'kidney function',
      'renal function',
    ],
  },
  { panel: STANDARD_LAB_PANELS.cardiac, terms: ['troponin', 'cardiac', 'bnp', 'probnp', 'ck-mb'] },
  {
    panel: STANDARD_LAB_PANELS.coag,
    terms: ['coag', 'coagulation', 'pt', 'prothrombin', 'inr', 'aptt'],
  },
  { panel: STANDARD_LAB_PANELS.lft, terms: ['lft', 'liver', 'alt', 'ast', 'bilirubin'] },
];

/** Other samples and other methods share these words. Their values have other limits. */
const NOT_A_BLOOD_PANEL =
  /urin|\bcsf\b|cerebrospinal|fluid|stool|clearance|breath|microalbumin|a1c|glycated|glycosylated|electrophoresis|fo?etal|ioni[sz]ed|g6pd|glucose-6|platelet (function|aggregation|antibod)/;

export function matchLabPanel(testName: string): LabPanelDefinition | null {
  const lower = testName.toLowerCase().trim();
  if (NOT_A_BLOOD_PANEL.test(lower)) return null;
  return PANEL_TERMS.find(({ terms }) => terms.some((term) => hasTerm(lower, term)))?.panel ?? null;
}

/** Patient records hold "male" and "female", the ranges "M" and "F". */
/** Most ranges below are for adults: from this age on. */
export const ADULT_AGE = 18;

/** What decides which range applies: sex, and the age on the day of the test. */
export function labPatientContext(
  patient: { date_of_birth?: string | null; gender?: string | null } | null | undefined,
  on: Date = new Date()
): LabPatientContext {
  const born = Date.parse(patient?.date_of_birth ?? '');
  return {
    ageYears: Number.isNaN(born) ? null : (on.getTime() - born) / (365.25 * 24 * 60 * 60 * 1000),
    sex: patient?.gender,
  };
}

const sexCode = (sex: string | null | undefined) =>
  ({ m: 'M', male: 'M', f: 'F', female: 'F' })[sex?.trim().toLowerCase() ?? ''];

/**
 * The parameter with the reference range that applies to this patient (CLIN-16).
 * The first matching demographic range overrides the base values; unknown age or sex keeps the base.
 */
export function resolveParameterForPatient(
  param: LabParameterDefinition,
  patient?: LabPatientContext
): LabParameterDefinition {
  if (!patient || !param.demographicRanges) return param;
  const sex = sexCode(patient.sex);
  const age =
    typeof patient.ageYears === 'number' && Number.isFinite(patient.ageYears)
      ? patient.ageYears
      : undefined;
  const range = param.demographicRanges.find((r) => {
    if (r.sex && sex !== r.sex) return false;
    if (r.minAgeYears !== undefined && (age === undefined || age < r.minAgeYears)) return false;
    if (r.maxAgeYears !== undefined && (age === undefined || age >= r.maxAgeYears)) return false;
    return true;
  });
  if (!range) return param;
  return {
    ...param,
    normalMin: range.normalMin ?? param.normalMin,
    normalMax: range.normalMax ?? param.normalMax,
    criticalLow: range.criticalLow ?? param.criticalLow,
    criticalHigh: range.criticalHigh ?? param.criticalHigh,
  };
}

function grade(param: LabParameterDefinition, value: number): ParameterEvaluationStatus {
  if (param.criticalLow !== undefined && value <= param.criticalLow) return 'critical_low';
  if (param.criticalHigh !== undefined && value >= param.criticalHigh) return 'critical_high';
  if (value < param.normalMin) return 'low';
  if (value > param.normalMax) return 'high';
  return 'normal';
}

export function evaluateNumericParameter(
  baseParam: LabParameterDefinition,
  value: number,
  patient?: LabPatientContext
): ParameterEvaluationResult {
  const param = resolveParameterForPatient(baseParam, patient);
  const status = grade(param, value);
  return {
    parameterId: param.id,
    name: param.name,
    value,
    unit: param.unit,
    status,
    isCritical: status === 'critical_low' || status === 'critical_high',
    referenceRange: `${param.normalMin} to ${param.normalMax} ${param.unit}`,
  };
}

const reportLine = ({ name, value, unit, status, referenceRange }: ParameterEvaluationResult) =>
  `${name}: ${value} ${unit}${status === 'normal' ? '' : `, ${status.replace('_', ' ')}`} (normal ${referenceRange})`;

export function evaluateLabPanel(
  panel: LabPanelDefinition,
  rawValues: Record<string, number | string | undefined | null>,
  patient?: LabPatientContext
): PanelEvaluationResult {
  const results = panel.parameters.flatMap((param) => {
    const value = parseFloat(String(rawValues[param.id] ?? ''));
    return Number.isFinite(value) ? [evaluateNumericParameter(param, value, patient)] : [];
  });
  const critical = results.filter(({ isCritical }) => isCritical);
  return {
    panelName: panel.panelName,
    results,
    hasCriticalPanic: critical.length > 0,
    criticalSummary: critical.map(({ name, value, unit }) => `${name} ${value} ${unit}`).join(', '),
    formattedReport: results.map(reportLine).join('\n'),
  };
}
