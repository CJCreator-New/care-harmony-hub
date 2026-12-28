import type { ReactNode } from 'react';
import { ChevronRight, UserPlus, UserSearch } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { SearchField } from '@/components/patients/SearchField';
import { ageAndSex, fullName, phoneEnding } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useSearchPatients, type Patient } from '@/lib/hooks/patients';

interface PersonLine {
  mrn: string;
  date_of_birth?: string | null;
  gender?: string | null;
  phone?: string | null;
}

/** "MRN-2610418, 41 y, female, phone ends 2345": what tells two people with one name apart. */
export const PatientFacts = ({ patient }: { patient: PersonLine }) => (
  <span className="block break-words text-sm text-muted-foreground">
    <span className="identifier">{patient.mrn}</span>
    {[ageAndSex(patient.date_of_birth, patient.gender), phoneEnding(patient.phone)]
      .filter(Boolean)
      .map((fact) => `, ${fact}`)}
  </span>
);

/** One row per person. Pressing a row chooses that person. */
export const PatientRows = ({
  label,
  patients,
  onChoose,
  renderDetail,
}: {
  label: string;
  patients: Patient[];
  onChoose: (patient: Patient) => void;
  renderDetail?: (patient: Patient) => ReactNode;
}) => (
  <ul aria-label={label} className="max-h-72 divide-y overflow-y-auto rounded-xl border bg-card">
    {patients.map((patient) => (
      <li key={patient.id}>
        <button
          type="button"
          onClick={() => onChoose(patient)}
          className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
        >
          <span className="min-w-0 flex-1">
            <span className="block break-words text-sm font-medium">{fullName(patient)}</span>
            <PatientFacts patient={patient} />
            {renderDetail?.(patient)}
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </li>
    ))}
  </ul>
);

interface PatientSearchProps {
  term: string;
  onTermChange: (term: string) => void;
  onChoose: (patient: Patient) => void;
  renderDetail?: (patient: Patient) => ReactNode;
  /** Offers registration under the results, whatever they are: a similar name is not the same person. */
  onRegister?: () => void;
  /** Shown until something is typed. */
  hint?: string;
  'aria-invalid'?: boolean;
}

/** The one way to find a patient at the desk: by name, MRN or phone. */
export function PatientSearch({
  term,
  onTermChange,
  onChoose,
  renderDetail,
  onRegister,
  hint = 'Type two letters of the name, the MRN or the phone number.',
  'aria-invalid': invalid,
}: PatientSearchProps) {
  const debounced = useDebouncedValue(term.trim(), 250);
  const { data, isError, isFetching, refetch } = useSearchPatients(debounced);
  const isTyping = term.trim().length >= 2;
  const isWaiting = isTyping && !isError && (debounced !== term.trim() || (!data && isFetching));

  const renderResults = () => {
    if (!isTyping) return <p className="text-sm text-muted-foreground">{hint}</p>;
    if (isError) return <DataError resource="matching patients" onRetry={() => void refetch()} />;
    if (isWaiting)
      return (
        <div role="status" aria-label="Searching patients" className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      );
    if (!data?.length)
      return (
        <EmptyState
          icon={UserSearch}
          size="sm"
          title={`No patient matches "${term.trim()}"`}
          description="Check the spelling, or try the phone number."
        />
      );
    return (
      <PatientRows
        label="Matching patients"
        patients={data}
        onChoose={onChoose}
        renderDetail={renderDetail}
      />
    );
  };

  return (
    <div className="space-y-3">
      <SearchField
        label="Search patients by name, MRN or phone"
        placeholder="Name, MRN or phone"
        aria-invalid={invalid}
        value={term}
        onChange={onTermChange}
      />
      <div className="min-h-32 space-y-3">
        {renderResults()}
        {onRegister && isTyping && !isWaiting && (
          <Button type="button" variant="outline" className="w-full" onClick={onRegister}>
            <UserPlus />
            Not on the list? Register a new patient
          </Button>
        )}
      </div>
    </div>
  );
}
