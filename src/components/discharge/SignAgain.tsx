import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useDischargeActions } from '@/modules/discharge-pipeline';
import { DischargePatient, NotSaved, ReasonField, type StepProps } from './DischargeDialogParts';
import { isReason, useStep } from './useStep';

export function SignAgain({ discharge, onDone, onCancel }: StepProps & { onCancel: () => void }) {
  const { clear, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  const [changes, setChanges] = useState('');
  const [tried, setTried] = useState(false);
  const [sentBack] = (discharge.metadata?.history ?? [])
    .filter((entry) => entry.action === 'sent_back')
    .slice(-1);

  const submit = () => {
    setTried(true);
    if (!isReason(changes)) return;
    void run(() => clear(discharge.id, {}, changes.trim()), 'Discharge signed again');
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Sign this discharge again</DialogTitle>
        <DialogDescription>
          Change the orders first. Pharmacy and billing then clear it again.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-6">
        <DischargePatient
          discharge={discharge}
          facts={[
            {
              label: sentBack ? `Sent back by ${sentBack.by}` : 'Sent back',
              value: discharge.rejection_reason ?? 'No reason was given',
            },
          ]}
        />
        <ReasonField
          id="discharge-changes"
          label="What did you change?"
          value={changes}
          onValueChange={setChanges}
          hint="Pharmacy, billing and the nurse can read this in the history."
          showError={tried}
        />
        <NotSaved error={error} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancel
        </Button>
        <Button type="button" onClick={submit} loading={isPending}>
          Sign again
        </Button>
      </DialogFooter>
    </>
  );
}
