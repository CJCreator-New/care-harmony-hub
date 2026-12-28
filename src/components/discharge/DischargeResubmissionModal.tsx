import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TriangleAlert } from 'lucide-react';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { usePatient } from '@/lib/hooks/patients';
import { toast } from 'sonner';
import { DischargePatient, ReasonField } from './DischargeDialogParts';

export interface DischargeResubmissionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: any;
  onResubmit: (workflowId: string, metadata: Record<string, unknown>) => Promise<void>;
  onCancel: (workflowId: string, reason: string) => Promise<void>;
  isLoading?: boolean;
}

export function DischargeResubmissionModal({
  open,
  onOpenChange,
  workflow,
  onResubmit,
  onCancel,
  isLoading = false,
}: DischargeResubmissionModalProps) {
  const { data: patient } = usePatient(workflow?.patient_id || '');
  const [remediationNotes, setRemediationNotes] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setRemediationNotes('');
      setCancelOpen(false);
    }
  }, [open]);

  if (!workflow) return null;

  const handleConfirmResubmit = async () => {
    if (remediationNotes.trim().length < 5) {
      toast.error(
        'Describe the clinical revisions made to resolve the return issue (min 5 characters).'
      );
      return;
    }

    const updatedMetadata = {
      ...(workflow.metadata || {}),
      remediation: {
        resolvedRejectionReason: workflow.rejection_reason,
        remediationNotes: remediationNotes.trim(),
        resubmittedAt: new Date().toISOString(),
      },
    };

    await onResubmit(workflow.id, updatedMetadata);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Review returned discharge</DialogTitle>
          <DialogDescription>
            Read why it came back, change the orders, then resubmit it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <DischargePatient patientId={workflow.patient_id} />

          <Alert variant="destructive">
            <TriangleAlert />
            <AlertDescription className="mb-0.5 font-semibold">Return rationale</AlertDescription>
            <AlertDescription className="break-words">
              {workflow.rejection_reason ||
                'Workflow was returned for clinical or administrative review.'}
            </AlertDescription>
          </Alert>

          <ReasonField
            id="remediation-notes"
            label="What you changed"
            value={remediationNotes}
            onValueChange={setRemediationNotes}
            example="Reviewed pharmacy interaction. Discontinued Lisinopril, replaced with Amlodipine 5 mg oral daily. Cleared for re-reconciliation."
          />
        </div>

        <DialogFooter className="sm:justify-between">
          <ConfirmDestructiveAction
            open={cancelOpen}
            onOpenChange={setCancelOpen}
            trigger={
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                disabled={isLoading}
              >
                Cancel this discharge
              </Button>
            }
            title="Cancel this discharge workflow?"
            description={
              <p>
                The discharge order for{' '}
                {patient ? `${patient.first_name} ${patient.last_name}` : 'this patient'} will be
                cancelled and cannot be resubmitted. The rationale is saved in the audit history.
              </p>
            }
            confirmLabel="Confirm cancellation"
            reasonLabel="Cancellation rationale"
            reasonPlaceholder="Patient condition requires extended admission. Discharge aborted."
            isPending={isLoading}
            onConfirm={(reason) => onCancel(workflow.id, reason)}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isLoading}
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={handleConfirmResubmit}
              loading={isLoading}
              disabled={remediationNotes.trim().length < 5}
            >
              Resubmit discharge
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
