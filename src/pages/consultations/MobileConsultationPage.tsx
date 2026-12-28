import { useState } from 'react';
import { MobileConsultation } from '@/components/doctor/MobileConsultation';
import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Combobox } from '@/components/ui/combobox';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { NotebookPen } from 'lucide-react';
import { usePatients } from '@/lib/hooks/patients';

export default function MobileConsultationPage() {
  const [selectedPatient, setSelectedPatient] = useState<string>('');
  const { data, isLoading, isError, refetch } = usePatients();
  const patients: any[] = (data as any)?.patients ?? [];

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          title="Mobile Consultation"
          description="Choose a patient, then type or dictate the notes."
        />

        {isError ? (
          <DataError resource="patients" onRetry={() => refetch()} />
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="mobile-patient">Patient</Label>
            {isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Combobox
                id="mobile-patient"
                placeholder="Choose a patient"
                searchPlaceholder="Name or MRN"
                emptyMessage="No patient matches. Check the spelling or search by MRN."
                value={selectedPatient}
                onValueChange={setSelectedPatient}
                options={patients.map((patient) => ({
                  value: patient.id,
                  label: `${patient.first_name} ${patient.last_name}`,
                  detail: `MRN: ${patient.mrn}`,
                }))}
              />
            )}
          </div>
        )}

        {selectedPatient ? (
          <MobileConsultation patientId={selectedPatient} />
        ) : (
          !isError && (
            <EmptyState
              icon={NotebookPen}
              title="No patient chosen"
              description="The notes open here once you choose a patient."
            />
          )
        )}
      </div>
    </DashboardLayout>
  );
}
