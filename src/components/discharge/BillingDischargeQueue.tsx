import { useState } from 'react';
import { useDischargeWorkflow, DischargeWorkflow } from '@/hooks/useDischargeWorkflow';
import { DischargeQueueSection } from './DischargeQueueSection';
import { FinancialClearanceModal } from './FinancialClearanceModal';
import { toast } from 'sonner';

export function BillingDischargeQueue({
  onViewHistory,
}: {
  onViewHistory?: (workflowId: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<DischargeWorkflow | null>(null);

  const { myQueue, isLoadingQueue, approveStep, rejectStep, isMutating } = useDischargeWorkflow(
    undefined,
    'billing'
  );

  const handleOpenModal = (workflow: DischargeWorkflow) => {
    setSelectedWorkflow(workflow);
    setModalOpen(true);
  };

  const handleApproveBilling = async (workflowId: string, metadata: Record<string, unknown>) => {
    await approveStep({
      workflowId,
      metadata,
    });
    setModalOpen(false);
    setSelectedWorkflow(null);
    toast.success('Financial clearance approved');
  };

  const handleRejectBilling = async (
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
    toast.warning('Discharge returned to pharmacy');
  };

  return (
    <>
      <DischargeQueueSection
        step="billing"
        title="Billing finalization queue"
        description="Check the charges and insurance, then settle the balance before the patient leaves."
        workflows={myQueue}
        isLoading={isLoadingQueue}
        emptyLabel="No discharge workflows are waiting on billing."
        actionLabel="Review the bill"
        onOpen={handleOpenModal}
        onViewHistory={onViewHistory}
        isMutating={isMutating}
      />

      <FinancialClearanceModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        workflow={selectedWorkflow}
        onApprove={handleApproveBilling}
        onReject={handleRejectBilling}
        isLoading={isMutating}
      />
    </>
  );
}
