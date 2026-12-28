import { fullName } from '@/components/patients/patientFormat';
import { PatientFacts } from '@/components/patients/PatientSearch';
import { Button } from '@/components/ui/button';
import type { Patient } from '@/lib/hooks/patients';

/** What a billing dialog needs to say whose bill this is. */
export type BillPatient = Pick<Patient, 'id' | 'first_name' | 'last_name' | 'mrn'> &
  Partial<Pick<Patient, 'date_of_birth' | 'gender' | 'phone'>>;

interface ChosenPatientProps {
  patient: BillPatient;
  /** Left out when the patient came with the row or page this was opened from. */
  onChange?: () => void;
  /** Default: "Change patient". */
  changeLabel?: string;
  disabled?: boolean;
}

/** Whose bill this is, on top of every billing dialog. */
export const ChosenPatient = ({
  patient,
  onChange,
  changeLabel = 'Change patient',
  disabled,
}: ChosenPatientProps) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
    <div className="min-w-0">
      <p className="break-words font-medium">{fullName(patient)}</p>
      <PatientFacts patient={patient} />
    </div>
    {onChange && (
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onChange}>
        {changeLabel}
      </Button>
    )}
  </div>
);
