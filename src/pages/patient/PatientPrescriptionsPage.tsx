import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { Pill } from 'lucide-react';
import { usePatientPrescriptions } from '@/lib/hooks/patients';
import type { PatientPrescription } from '@/lib/hooks/patients/usePatientPortal';
import { hasNoAccess } from '@/lib/hooks/patients/portalAccess';
import { parseThread } from '@/lib/clinical/prescriptionThread';
import { usePatientRefillRequests } from '@/hooks/useRefillRequests';
import { RefillRequestModal } from '@/components/prescriptions/RefillRequestModal';
import { MedicineDirections, PatientStatusBadge } from '@/components/patient/PatientRecordRows';
import { formatDate } from '@/components/patient/patientFormat';
import { NoAccess } from '@/components/patient/NoAccess';

/** The words on the paper prescription, so that a pharmacist or relative can compare. */
const asWritten = (item: PatientPrescription['items'][number]) =>
  [item.dosage, item.frequency, item.duration, item.instructions]
    .map((text) => text?.trim())
    .filter(Boolean)
    .join(', ');

export default function PatientPrescriptionsPage() {
  const { prescriptions, loading: isLoading, error, refetch } = usePatientPrescriptions();
  const {
    refillRequests = [],
    error: refillError,
    refetch: refetchRefills,
  } = usePatientRefillRequests();
  const [refilling, setRefilling] = useState<PatientPrescription | null>(null);

  const isRefillWaiting = (prescriptionId: string) =>
    refillRequests.some(
      (request) => request.prescription_id === prescriptionId && request.status === 'pending'
    );

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader title="My prescriptions" description="Your medicines, and how to take them" />

        {refillError && !hasNoAccess(error) && (
          <DataError resource="your refill requests" onRetry={() => void refetchRefills()} />
        )}

        {hasNoAccess(error) ? (
          <NoAccess error={error} />
        ) : error ? (
          <DataError resource="your prescriptions" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="space-y-4" role="status" aria-label="Loading your prescriptions">
            {['a', 'b'].map((key) => (
              <div key={key} className="surface space-y-3 p-4">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-6 w-56 max-w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ))}
          </div>
        ) : prescriptions.length === 0 ? (
          <div className="surface">
            <EmptyState
              icon={Pill}
              title="No prescriptions"
              description="Medicines your doctor prescribes will appear here, with how to take them."
            />
          </div>
        ) : (
          <div className="space-y-4">
            {prescriptions.map((rx) => {
              // Questions between the pharmacist and the doctor are not directions for the patient.
              const { note } = parseThread(rx.notes);
              return (
                <section key={rx.id} className="surface min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold">{formatDate(rx.created_at)}</h2>
                      {rx.prescriber && (
                        <p className="text-sm text-muted-foreground">
                          Dr. {rx.prescriber.first_name} {rx.prescriber.last_name}
                        </p>
                      )}
                    </div>
                    <PatientStatusBadge kind="prescription" status={rx.status} />
                  </div>

                  <div className="space-y-4 p-4">
                    <ul className="divide-y">
                      {rx.items.map((item) => (
                        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                          <MedicineDirections
                            item={item}
                            note={asWritten(item) && `As prescribed: ${asWritten(item)}`}
                          />
                        </li>
                      ))}
                    </ul>

                    {note && (
                      <p className="whitespace-pre-wrap break-words border-t pt-4">
                        <span className="font-semibold">Notes:</span> {note}
                      </p>
                    )}

                    {isRefillWaiting(rx.id) ? (
                      <Badge variant="warning">Refill requested, waiting for the hospital</Badge>
                    ) : (
                      rx.status === 'dispensed' && (
                        <Button
                          variant="outline"
                          onClick={() => setRefilling(rx)}
                          aria-label={`Request refill of the prescription from ${formatDate(rx.created_at)}`}
                        >
                          Request refill
                        </Button>
                      )
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {refilling && (
        <RefillRequestModal
          open
          onOpenChange={(open) => !open && setRefilling(null)}
          prescription={refilling}
        />
      )}
    </DashboardLayout>
  );
}
