// @ts-nocheck
import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataError } from '@/components/common/DataStatus';
import { AlertTriangle, Pill } from 'lucide-react';
import { usePatientPrescriptions } from '@/lib/hooks/patients';
import { usePatientRefillRequests } from '@/hooks/useRefillRequests';
import { RefillRequestModal } from '@/components/prescriptions/RefillRequestModal';
import { ForensicTimeline } from '@/components/audit/ForensicTimeline';
import { AuditTimeline } from '@/components/audit/AuditTimeline';
import { useAmendmentAlerts } from '@/hooks/useAmendmentAlerts';
import { MedicineDirections, PatientStatusBadge } from '@/components/patient/PatientRecordRows';
import { formatDate, isUnlinked } from '@/components/patient/patientFormat';
import { UnlinkedSignIn } from '@/components/patient/UnlinkedSignIn';

export default function PatientPrescriptionsPage() {
  const { prescriptions = [], loading: isLoading, error, refetch } = usePatientPrescriptions();
  const {
    refillRequests = [],
    error: refillError,
    refetch: refetchRefills,
  } = usePatientRefillRequests();
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const { alerts: amendmentAlerts } = useAmendmentAlerts(null);

  // Check if any prescription has recent amendments
  const getRecentAmendment = (rxId: string) => {
    return amendmentAlerts.find(
      (a) => a.recordId === rxId && a.recordType === 'prescription' && a.unread
    );
  };

  const hasPendingRefill = (prescriptionId: string) => {
    return refillRequests.some(
      (r) => r.prescription_id === prescriptionId && r.status === 'pending'
    );
  };
  const pendingRefills = refillRequests.filter((r) => r.status === 'pending');

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader title="My prescriptions" description="Your medicines, and how to take them" />

        {refillError && !isUnlinked(error) && (
          <DataError resource="your refill requests" onRetry={() => void refetchRefills()} />
        )}

        {isUnlinked(error) ? (
          <UnlinkedSignIn />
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
            {prescriptions.map((rx) => (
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
                  {getRecentAmendment(rx.id) && (
                    <Alert variant="warning">
                      <AlertTriangle aria-hidden="true" />
                      <AlertTitle>Prescription recently amended</AlertTitle>
                      <AlertDescription>
                        This prescription was changed. Open Changes below to see what is different.
                      </AlertDescription>
                    </Alert>
                  )}

                  <Tabs defaultValue="details">
                    <TabsList>
                      <TabsTrigger value="details">How to take</TabsTrigger>
                      <TabsTrigger value="timeline">Changes</TabsTrigger>
                    </TabsList>

                    <TabsContent value="details">
                      <ul className="divide-y">
                        {rx.items.map((item) => (
                          <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                            <MedicineDirections item={item} />
                          </li>
                        ))}
                      </ul>
                    </TabsContent>

                    <TabsContent value="timeline" className="space-y-6">
                      <AuditTimeline recordId={rx.id} recordType="prescription" />
                      <ForensicTimeline prescriptionId={rx.id} showOwnOnly />
                    </TabsContent>
                  </Tabs>

                  {rx.notes && (
                    <p className="border-t pt-4">
                      <span className="font-semibold">Notes:</span> {rx.notes}
                    </p>
                  )}

                  {hasPendingRefill(rx.id) ? (
                    <Badge variant="warning">Refill requested, waiting for the hospital</Badge>
                  ) : (
                    rx.status === 'dispensed' && (
                      <Button
                        variant="outline"
                        onClick={() => setSelectedPrescription(rx)}
                        aria-label={`Request refill of the prescription from ${formatDate(rx.created_at)}`}
                      >
                        Request refill
                      </Button>
                    )
                  )}
                </div>
              </section>
            ))}
          </div>
        )}

        {pendingRefills.length > 0 && (
          <section className="surface">
            <h2 className="border-b px-4 py-3 text-base font-semibold">Pending refill requests</h2>
            <ul className="divide-y">
              {pendingRefills.map((request) => (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4"
                >
                  <div className="min-w-0">
                    <p className="break-words font-semibold">
                      {(request.prescription?.items ?? request.prescription?.prescription_items)
                        ?.map((i) => i.medication_name)
                        .join(', ')}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Requested {formatDate(request.requested_at)}
                    </p>
                  </div>
                  <PatientStatusBadge kind="request" status={request.status} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {selectedPrescription && (
        <RefillRequestModal
          open={!!selectedPrescription}
          onOpenChange={(open) => !open && setSelectedPrescription(null)}
          prescription={{
            id: selectedPrescription.id,
            patient_id: selectedPrescription.patient_id,
            hospital_id: selectedPrescription.hospital_id,
            items: selectedPrescription.items,
          }}
        />
      )}
    </DashboardLayout>
  );
}
