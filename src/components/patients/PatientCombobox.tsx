import type { ComponentProps } from 'react';

import { DataError } from '@/components/common/DataStatus';
import { ageAndSex, fullName, phoneEnding } from '@/components/patients/patientFormat';
import { Combobox } from '@/components/ui/combobox';
import type { usePatients } from '@/lib/hooks/patients';

type PatientComboboxProps = Omit<
  ComponentProps<typeof Combobox>,
  'options' | 'placeholder' | 'searchPlaceholder' | 'emptyMessage'
> & {
  /** The `usePatients` result of the form, so a failed list is said instead of shown as empty. */
  patients: Pick<ReturnType<typeof usePatients>, 'data' | 'isError' | 'refetch'>;
};

/** Chooses one patient by name or MRN. */
export const PatientCombobox = ({ patients, disabled, ...props }: PatientComboboxProps) => (
  <div className="space-y-2">
    <Combobox
      {...props}
      disabled={disabled || !patients.data}
      aria-busy={!patients.data && !patients.isError}
      placeholder={patients.data || patients.isError ? 'Choose a patient' : 'Loading patients'}
      searchPlaceholder="Type a name or MRN"
      emptyMessage="No patient matches. Check the spelling or the MRN."
      options={(patients.data?.patients ?? []).map((patient) => ({
        value: patient.id,
        label: fullName(patient),
        // Two people can share a name. The age, sex and phone tell them apart.
        detail: [
          patient.mrn,
          ageAndSex(patient.date_of_birth, patient.gender),
          phoneEnding(patient.phone),
        ]
          .filter(Boolean)
          .join(', '),
      }))}
    />
    {patients.isError && <DataError resource="patients" onRetry={() => void patients.refetch()} />}
  </div>
);
