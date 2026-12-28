import { useState } from 'react';
import { useDischargeWorkflow, DischargeWorkflow } from '@/hooks/useDischargeWorkflow';
import { DischargeQueueSection } from './DischargeQueueSection';
import { NursingDischargeChecklistModal } from './NursingDischargeChecklistModal';
import { toast } from 'sonner';

export function NurseDischargeQueue({
  onViewHistory,
}: {
  onViewHistory?: (workflowId: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<DischargeWorkflow | null>(null);

  const { myQueue, isLoadingQueue, approveStep, rejectStep, isMutating } = useDischargeWorkflow(
    undefined,
    'nurse'
  );

  const handleOpenModal = (workflow: DischargeWorkflow) => {
    setSelectedWorkflow(workflow);
    setModalOpen(true);
  };

  const handleApproveDischarge = async (workflowId: string, metadata: Record<string, unknown>) => {
    await approveStep({
      workflowId,
      metadata,
    });
    setModalOpen(false);
    setSelectedWorkflow(null);
    toast.success('Physical discharge complete');
  };

  const handleRejectDeterioration = async (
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
    toast.error(
      'Discharge aborted due to clinical deterioration. Case returned directly to the doctor.'
    );
  };

  return (
    <>
      <DischargeQueueSection
        step="nurse"
        title="Ready for nursing release"
        description="Check lines and catheters, vital signs, teach-back education and transport, then release the patient."
        workflows={myQueue}
        isLoading={isLoadingQueue}
        emptyLabel="No discharge workflows are waiting on nursing."
        actionLabel="Open safety checklist"
        onOpen={handleOpenModal}
        onViewHistory={onViewHistory}
        isMutating={isMutating}
      />

      <NursingDischargeChecklistModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        workflow={selectedWorkflow}
        onApprove={handleApproveDischarge}
        onReject={handleRejectDeterioration}
        isLoading={isMutating}
      />
    </>
  );
}
