import { useState } from 'react';
import { useDischargeWorkflow, DischargeWorkflow } from '@/hooks/useDischargeWorkflow';
import { DischargeQueueSection } from './DischargeQueueSection';
import { MedicationReconciliationModal } from './MedicationReconciliationModal';
import { toast } from 'sonner';

export function PharmacistDischargeQueue({
  onViewHistory,
}: {
  onViewHistory?: (workflowId: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<DischargeWorkflow | null>(null);

  const { myQueue, isLoadingQueue, approveStep, rejectStep, isMutating } = useDischargeWorkflow(
    undefined,
    'pharmacist'
  );

  const handleOpenModal = (workflow: DischargeWorkflow) => {
    setSelectedWorkflow(workflow);
    setModalOpen(true);
  };

  const handleApproveReconciliation = async (
    workflowId: string,
    metadata: Record<string, unknown>
  ) => {
    await approveStep({
      workflowId,
      metadata,
    });
    setModalOpen(false);
    setSelectedWorkflow(null);
    toast.success('Medication reconciliation approved');
  };

  const handleRejectReconciliation = async (
    workflowId: string,
    reason: string,
    rejectionType: 'clinical' | 'administrative'
  ) => {
    await rejectStep({
      workflowId,
      reason,
      rejectionType,
    });
    setModalOpen(false);
    setSelectedWorkflow(null);
    toast.warning('Discharge returned to the doctor for medication correction');
  };

  return (
    <>
      <DischargeQueueSection
        step="pharmacist"
        title="Pharmacy clearance queue"
        description="Reconcile inpatient medications, take-home prescriptions and orders still in progress."
        workflows={myQueue}
        isLoading={isLoadingQueue}
        emptyLabel="No discharge workflows are waiting on pharmacy."
        actionLabel="Reconcile medications"
        onOpen={handleOpenModal}
        onViewHistory={onViewHistory}
        isMutating={isMutating}
      />

      <MedicationReconciliationModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        workflow={selectedWorkflow}
        onApprove={handleApproveReconciliation}
        onReject={handleRejectReconciliation}
        isLoading={isMutating}
      />
    </>
  );
}
