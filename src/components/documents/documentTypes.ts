export interface ClinicalDocument {
  id: string;
  title: string;
  file_name: string;
  file_path: string;
  file_size: number | null;
  mime_type: string | null;
  document_type: string;
  description: string | null;
  is_confidential: boolean | null;
  created_at: string;
  patient?: {
    first_name: string;
    last_name: string;
    mrn: string;
  };
  uploader?: {
    first_name: string;
    last_name: string;
  };
}

export const DOCUMENT_TYPES = [
  { value: 'lab_report', label: 'Lab report' },
  { value: 'imaging', label: 'Imaging or radiology' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'consent', label: 'Consent form' },
  { value: 'referral', label: 'Referral letter' },
  { value: 'discharge', label: 'Discharge summary' },
  { value: 'insurance', label: 'Insurance document' },
  { value: 'identification', label: 'ID document' },
  { value: 'other', label: 'Other' },
];

export const documentTypeLabel = (type: string) =>
  DOCUMENT_TYPES.find(({ value }) => value === type)?.label ?? type.replace(/_/g, ' ');

/** "240.0 KB". Empty when the size was not stored. */
export const formatFileSize = (bytes: number | null) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};
