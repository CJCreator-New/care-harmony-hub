export interface ICD10Code {
  id: string;
  code: string;
  short_description: string;
  long_description?: string;
  category?: string;
  chapter?: string;
  is_billable: boolean;
}

export interface StructuredDiagnosis {
  id: string;
  icd_code: string;
  description: string;
  type: 'primary' | 'secondary' | 'differential' | 'rule-out';
  notes?: string;
  added_at: string;
}

export const DIAGNOSIS_TYPES = [
  { value: 'primary', label: 'Primary', description: 'Main diagnosis for the visit' },
  { value: 'secondary', label: 'Secondary', description: 'Additional active diagnoses' },
  { value: 'differential', label: 'Differential', description: 'Possible diagnoses to consider' },
  { value: 'rule-out', label: 'Rule Out', description: 'Diagnoses to exclude' },
] as const;
