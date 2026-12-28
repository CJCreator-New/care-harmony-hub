import { useState } from 'react';
import {
  usePrescriptions,
  useDispensePrescription,
  useApprovePrescription,
  useClarifyPrescription,
} from '@/lib/hooks/pharmacy';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicalMetrics } from '@/hooks/useClinicalMetrics';
import { usePrescriptionApprovalWorkflow } from '@/hooks/usePrescriptionApprovalWorkflow';
import { usePermissions } from '@/hooks/usePermissions';
import { PrescriptionDispensingModal } from '@/components/pharmacy/PrescriptionDispensingModal';
import { PrescriptionApprovalModal } from '@/components/pharmacy/PrescriptionApprovalModal';
import { PrescriptionClarificationModal } from '@/components/pharmacy/PrescriptionClarificationModal';
import { AmendmentModal } from '@/components/audit/AmendmentModal';
import {
  PrescriptionItemLines,
  SafetyAlertBadges,
} from '@/components/pharmacy/PrescriptionSummary';
import { priorityOf, sortPrescriptionQueue } from '@/components/pharmacy/prescriptionOrder';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { SkeletonTable } from '@/components/ui/skeleton';
import { CheckCircle2, Search } from 'lucide-react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { toast } from 'sonner';
import { DataError } from '@/components/common/DataStatus';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Pending Review', variant: 'warning' },
  verified: { label: 'Ready to dispense', variant: 'info' },
  partially_dispensed: { label: 'Partly dispensed', variant: 'warning' },
  dispensed: { label: 'Dispensed', variant: 'success' },
  pending_clarification: { label: 'Waiting for prescriber', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

export function PrescriptionQueue() {
  const { isEnabled } = useFeatureFlags();
  // Feature gate: V2 enhanced pharmacy queue wraps behind pharmacy_flow_v2 flag
  // if (isEnabled('pharmacy_flow_v2')) { /* use enhanced v2 UI */ } else { /* legacy UI */ }

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const [amendmentModalOpen, setAmendmentModalOpen] = useState(false);
  const [selectedForAmendment, setSelectedForAmendment] = useState<any>(null);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | undefined>(undefined);
  const [selectedForApproval, setSelectedForApproval] = useState<any>(null);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [selectedForClarification, setSelectedForClarification] = useState<any>(null);
  const [clarificationModalOpen, setClarificationModalOpen] = useState(false);

  const {
    data: prescriptions,
    isLoading,
    isError: prescriptionsError,
    refetch: refetchPrescriptions,
  } = usePrescriptions();
  const dispenseMutation = useDispensePrescription();
  const approveMutation = useApprovePrescription();
  const clarifyMutation = useClarifyPrescription();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { primaryRole } = useAuth();
  const permissions = usePermissions();
  const { recordOperation, recordCustomEvent, getCorrelation } = useClinicalMetrics();
  const canManagePrescriptions = permissions.can('prescriptions:write');

  // Prescription approval workflow integration (CLIN-001 / ADR-0004)
  const {
    workflow: approvalWorkflow,
    advanceStep: advanceApprovalStep,
    canApprove,
    canReject,
    canDispense: canWorkflowDispense,
  } = usePrescriptionApprovalWorkflow(
    selectedWorkflowId
      ? { workflowId: selectedWorkflowId }
      : selectedPrescription?.id
        ? { prescriptionId: selectedPrescription.id }
        : undefined
  );

  const filteredPrescriptions = prescriptions?.filter(
    (p) =>
      p.patient?.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.patient?.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.patient?.mrn.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleDispense = async (safetyData: {
    batchNumber: string;
    patientVerified: boolean;
    safetyChecksComplete: boolean;
    reason: string;
    notes: string;
    items: Array<{
      itemId?: string;
      medicationName: string;
      prescribedQuantity: number;
      dispensedQuantity: number;
      batchNumber?: string;
    }>;
    witness?: {
      witnessName: string;
      witnessRole: string;
      photoIdVerified: boolean;
    };
  }) => {
    if (!selectedPrescription) return;

    // ADR-0004: Strict Pharmacist-Gated Invariant - verify approval prior to dispensing
    if (selectedPrescription.status === 'pending' && approvalWorkflow?.status !== 'approved') {
      toast.error(
        'ADR-0004 Invariant: Prescription must be verified and approved by a pharmacist prior to dispensing'
      );
      return;
    }

    // Capture before clearing selection
    const prescriptionId = selectedPrescription.id as string;
    const patientId = selectedPrescription.patient_id as string | undefined;
    const firstMedName = selectedPrescription.items?.[0]?.medication_name as string | undefined;
    const itemCount = selectedPrescription.items?.length || 0;

    // Phase 3B: Record prescription dispensing with telemetry
    await recordOperation(
      {
        operationName: 'dispense_prescription',
        workflowType: 'prescription',
        attributes: {
          'prescription.id': prescriptionId,
          'patient.id': patientId || 'unknown',
          'medication.name': firstMedName || 'unknown',
          'item.count': itemCount,
          'correlation.id': getCorrelation().id,
        },
      },
      async () => {
        await dispenseMutation.mutateAsync({
          prescriptionId,
          batchNumber: safetyData.batchNumber,
          notes: safetyData.notes,
          patientVerified: safetyData.patientVerified,
          safetyChecksComplete: safetyData.safetyChecksComplete,
          items: safetyData.items,
          witness: safetyData.witness,
          reason: safetyData.reason,
        });

        // Emit canonical dispense event for downstream patient notification rules.
        if (patientId && firstMedName) {
          await triggerWorkflow({
            type: WORKFLOW_EVENT_TYPES.MEDICATION_DISPENSED,
            patientId,
            data: {
              prescriptionId,
              medicationName: firstMedName,
              batchNumber: safetyData.batchNumber,
              hasWitness: !!safetyData.witness,
            },
          });
        }
      }
    );

    // Record custom event for analytics
    recordCustomEvent('prescription.dispensed', {
      prescription_id: prescriptionId,
      patient_id: patientId,
      medication_name: firstMedName,
      item_count: itemCount,
      batch_number: safetyData.batchNumber,
      is_witnessed: !!safetyData.witness,
    });

    setSelectedPrescription(null);
  };

  const rows = sortPrescriptionQueue(filteredPrescriptions ?? []);

  const statusBadge = (status: string) => {
    const { label, variant } = STATUS[status] ?? { label: status, variant: 'outline' };
    return (
      <Badge variant={variant} className="whitespace-normal md:whitespace-nowrap">
        {label}
      </Badge>
    );
  };
  const patientName = (p: any) =>
    p.patient ? `${p.patient.first_name} ${p.patient.last_name}` : 'Patient not recorded';
  const prescriberName = (p: any) =>
    p.prescriber?.last_name ? `Dr. ${p.prescriber.last_name}` : 'Not recorded';

  const rowActions = (p: any) => {
    const forPatient = (
      <span className="sr-only">
        {' '}
        for {patientName(p)}, {p.items?.[0]?.medication_name}
      </span>
    );
    return (
      <>
        {p.status === 'pending' && canManagePrescriptions && (
          <Button
            size="sm"
            disabled={approveMutation.isPending}
            onClick={() => {
              setSelectedForApproval(p);
              setApprovalModalOpen(true);
            }}
          >
            Review & Approve
            {forPatient}
          </Button>
        )}
        {(p.status === 'verified' || p.status === 'partially_dispensed') && (
          <Button size="sm" onClick={() => setSelectedPrescription(p)}>
            {p.status === 'partially_dispensed' ? 'Dispense remainder' : 'Dispense'}
            {forPatient}
          </Button>
        )}
        {p.status !== 'verified' &&
          p.status !== 'pending' &&
          p.status !== 'partially_dispensed' && (
            <Button variant="outline" size="sm" onClick={() => setSelectedPrescription(p)}>
              Details
              {forPatient}
            </Button>
          )}
        {(p.status === 'pending' || p.status === 'verified') && canManagePrescriptions && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedForClarification(p);
              setClarificationModalOpen(true);
            }}
          >
            Ask prescriber
            {forPatient}
          </Button>
        )}
        {permissions.can('consultations:write') && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedForAmendment(p);
              setAmendmentModalOpen(true);
            }}
          >
            Amend
            {forPatient}
          </Button>
        )}
      </>
    );
  };

  return (
    <section aria-label="Prescriptions" className="space-y-4">
      <div className="relative sm:max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search prescriptions"
          placeholder="Search by patient or MRN..."
          className="pl-9"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {prescriptionsError ? (
        <DataError resource="prescriptions" onRetry={() => refetchPrescriptions()} />
      ) : isLoading ? (
        <div role="status" aria-busy="true" aria-label="Loading prescriptions">
          <SkeletonTable rows={6} columns={6} />
        </div>
      ) : rows.length === 0 ? (
        <div className="surface">
          {searchTerm ? (
            <EmptyState
              icon={Search}
              title="No prescriptions match"
              description={`Nothing found for "${searchTerm}". Search looks at patient names and MRNs.`}
              action={
                <Button variant="outline" onClick={() => setSearchTerm('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title="No prescriptions yet"
              description="A prescription appears here as soon as a doctor signs it."
            />
          )}
        </div>
      ) : (
        <>
          <div className="surface hidden md:block">
            <Table scrollLabel="Prescriptions">
              <TableHeader>
                <TableRow>
                  <TableHead>Priority</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Medication</TableHead>
                  <TableHead>Prescribed</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Next step</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="align-top">
                      <PriorityBadge priority={priorityOf(p)} />
                    </TableCell>
                    <TableCell className="align-top">
                      <span className="block font-medium">{patientName(p)}</span>
                      <span className="identifier text-muted-foreground">{p.patient?.mrn}</span>
                    </TableCell>
                    <TableCell className="space-y-1.5 align-top">
                      <SafetyAlertBadges prescription={p} />
                      <PrescriptionItemLines items={p.items} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap align-top">
                      {formatDistanceToNowStrict(new Date(p.created_at), { addSuffix: true })}
                      <span className="block text-xs text-muted-foreground">
                        {format(new Date(p.created_at), 'd MMM yyyy, HH:mm')}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {prescriberName(p)}
                      </span>
                    </TableCell>
                    <TableCell className="align-top">{statusBadge(p.status)}</TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap justify-end gap-2">{rowActions(p)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TableCardList>
            {rows.map((p) => (
              <TableCard
                key={p.id}
                title={
                  <span className="grid gap-2">
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block break-words">{patientName(p)}</span>
                        <span className="identifier font-normal text-muted-foreground">
                          {p.patient?.mrn}
                        </span>
                      </span>
                      <PriorityBadge priority={priorityOf(p)} />
                    </span>
                    <SafetyAlertBadges prescription={p} />
                  </span>
                }
                fields={[
                  { label: 'Medication', value: <PrescriptionItemLines items={p.items} /> },
                  { label: 'Status', value: statusBadge(p.status) },
                  {
                    label: 'Prescribed',
                    value: `${formatDistanceToNowStrict(new Date(p.created_at), { addSuffix: true })}, ${prescriberName(p)}`,
                  },
                ]}
                actions={rowActions(p)}
              />
            ))}
          </TableCardList>
        </>
      )}

      {/* Pharmacist Approval & Inline DUR Safety Modal (A2) */}
      <PrescriptionApprovalModal
        open={approvalModalOpen}
        onOpenChange={(open) => {
          setApprovalModalOpen(open);
          if (!open) setSelectedForApproval(null);
        }}
        prescription={selectedForApproval}
        onApprove={async ({ prescriptionId, notes, safety }) => {
          await approveMutation.mutateAsync({ prescriptionId, notes, safety });
          setApprovalModalOpen(false);
          setSelectedForApproval(null);
        }}
        isLoading={approveMutation.isPending}
      />

      {/* Prescriber Clarification Inquiry Modal (A5) */}
      <PrescriptionClarificationModal
        open={clarificationModalOpen}
        onOpenChange={(open) => {
          setClarificationModalOpen(open);
          if (!open) setSelectedForClarification(null);
        }}
        prescription={selectedForClarification}
        onClarify={async ({
          prescriptionId,
          clarificationReason,
          category,
          prescriberId,
          patientId,
        }) => {
          await clarifyMutation.mutateAsync({
            prescriptionId,
            clarificationReason,
            category,
            prescriberId,
            patientId,
          });
          setClarificationModalOpen(false);
          setSelectedForClarification(null);
        }}
        isLoading={clarifyMutation.isPending}
      />

      {/* Dispensing Safety-Check Modal */}
      <PrescriptionDispensingModal
        open={!!selectedPrescription}
        onOpenChange={(open) => {
          if (!open) setSelectedPrescription(null);
        }}
        prescription={
          selectedPrescription
            ? {
                id: selectedPrescription.id,
                patient_name:
                  `${selectedPrescription.patient?.first_name ?? ''} ${selectedPrescription.patient?.last_name ?? ''}`.trim(),
                patient_mrn: selectedPrescription.patient?.mrn ?? '',
                doctor_name:
                  `Dr. ${selectedPrescription.prescriber?.first_name ?? ''} ${selectedPrescription.prescriber?.last_name ?? ''}`.trim(),
                items: (selectedPrescription.items ?? []).map((item: any) => ({
                  id: item.id,
                  medication_name: item.medication_name,
                  dosage: item.dosage ?? '',
                  frequency: item.frequency ?? '',
                  duration: item.duration ?? '',
                  quantity: item.quantity ?? 0,
                  instructions: item.instructions ?? '',
                })),
                created_at: selectedPrescription.created_at,
                safety_findings: [
                  ...(selectedPrescription.allergy_alerts ?? []),
                  ...(selectedPrescription.drug_interactions ?? []),
                ],
              }
            : null
        }
        onDispense={handleDispense}
        isLoading={dispenseMutation.isPending || !canManagePrescriptions}
      />

      {/* Phase 2B: Amendment Modal */}
      <AmendmentModal
        isOpen={amendmentModalOpen}
        onClose={() => {
          setAmendmentModalOpen(false);
          setSelectedForAmendment(null);
        }}
        prescriptionId={selectedForAmendment?.id || ''}
        items={selectedForAmendment?.items || []}
        patientName={
          selectedForAmendment?.patient
            ? `${selectedForAmendment.patient.first_name} ${selectedForAmendment.patient.last_name}`
            : 'Patient'
        }
        onAmendmentSuccess={() => {
          toast.success('Amendment submitted for audit');
          setAmendmentModalOpen(false);
          setSelectedForAmendment(null);
        }}
      />
    </section>
  );
}
