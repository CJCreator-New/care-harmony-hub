import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { useDischargeWorkflow, DischargeWorkflow } from '@/hooks/useDischargeWorkflow';
import { DischargeQueueSection } from './DischargeQueueSection';
import { InitiateDischargeModal } from './InitiateDischargeModal';
import { DischargeResubmissionModal } from './DischargeResubmissionModal';
import { toast } from 'sonner';

export function DoctorDischargeQueue({
  onViewHistory,
}: {
  onViewHistory?: (workflowId: string) => void;
}) {
  const [initiateModalOpen, setInitiateModalOpen] = useState(false);
  const [resubmissionModalOpen, setResubmissionModalOpen] = useState(false);
  const [selectedWorkflow, setSelectedWorkflow] = useState<DischargeWorkflow | null>(null);

  const {
    myQueue,
    isLoadingQueue,
    initiateDischarge,
    dischargeAMA,
    approveStep,
    cancelWorkflow,
    isMutating,
  } = useDischargeWorkflow(undefined, 'doctor');

  const handleOpenRemediate = (workflow: DischargeWorkflow) => {
    setSelectedWorkflow(workflow);
    setResubmissionModalOpen(true);
  };

  const handleInitiateDischarge = async (data: {
    patientId: string;
    consultationId?: string;
    isAMA: boolean;
    metadata: Record<string, unknown>;
  }) => {
    if (data.isAMA) {
      // Direct AMA fast-track
      const draft = await initiateDischarge({
        patientId: data.patientId,
        consultationId: data.consultationId,
        metadata: data.metadata,
      });
      const workflowId = (draft as any)?.id || (draft as any)?.data?.id;
      if (workflowId) {
        await dischargeAMA({
          workflowId,
          reason: 'Against Medical Advice discharge requested by patient with verified capacity.',
          metadata: data.metadata,
        });
        toast.success('Against Medical Advice (AMA) discharge recorded');
      } else {
        toast.error(
          'The discharge order was started, but it was not recorded as Against Medical Advice (AMA).'
        );
      }
    } else {
      await initiateDischarge({
        patientId: data.patientId,
        consultationId: data.consultationId,
        metadata: data.metadata,
      });
      toast.success('Discharge started. Pharmacy and billing have been told.');
    }
    setInitiateModalOpen(false);
  };

  const handleResubmitWorkflow = async (workflowId: string, metadata: Record<string, unknown>) => {
    // When doctor resubmits a returned case, advance it back to pharmacy
    await approveStep({
      workflowId,
      metadata,
    });
    setResubmissionModalOpen(false);
    setSelectedWorkflow(null);
    toast.success('Discharge resubmitted to pharmacy');
  };

  const handleCancelWorkflow = async (workflowId: string, reason: string) => {
    // The reason is written to the discharge audit trail by the pipeline engine.
    const payload = { workflowId, reason };
    await cancelWorkflow(payload);
    setResubmissionModalOpen(false);
    setSelectedWorkflow(null);
    toast.info('Discharge cancelled');
  };

  return (
    <>
      <DischargeQueueSection
        step="doctor"
        title="Returned to the doctor"
        description="Pharmacy, billing or nursing sent these back for a clinical change."
        workflows={myQueue}
        isLoading={isLoadingQueue}
        emptyLabel="No discharge workflows are waiting on the doctor."
        actionLabel="Review and resubmit"
        onOpen={handleOpenRemediate}
        onViewHistory={onViewHistory}
        isMutating={isMutating}
        action={
          <Button onClick={() => setInitiateModalOpen(true)}>
            <Plus aria-hidden="true" />
            New discharge order
          </Button>
        }
      />

      <InitiateDischargeModal
        open={initiateModalOpen}
        onOpenChange={setInitiateModalOpen}
        onInitiate={handleInitiateDischarge}
        isLoading={isMutating}
      />

      <DischargeResubmissionModal
        open={resubmissionModalOpen}
        onOpenChange={setResubmissionModalOpen}
        workflow={selectedWorkflow}
        onResubmit={handleResubmitWorkflow}
        onCancel={handleCancelWorkflow}
        isLoading={isMutating}
      />
    </>
  );
}
