import { useState } from 'react';
import { OctagonAlert } from 'lucide-react';

import { Field } from '@/components/inventory/Field';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { useAskPrescriber, type Prescription } from '@/lib/hooks/pharmacy';

import { PrescriptionItemLines } from './PrescriptionSummary';

interface AskPrescriberDialogProps {
  prescription: Prescription;
  /** Filled in for a substitute, and still open to change. */
  question?: string;
  onClose: () => void;
}

/** One question in the pharmacist's own words. The prescription waits until the doctor answers. */
export function AskPrescriberDialog({
  prescription,
  question = '',
  onClose,
}: AskPrescriberDialogProps) {
  const { patient, prescriber } = prescription;
  const doctor = prescriber
    ? `Dr. ${prescriber.first_name} ${prescriber.last_name}`
    : 'the prescriber';
  const [text, setText] = useState(question);
  const [isMissing, setIsMissing] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { mutateAsync: ask, isPending } = useAskPrescriber();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending) return;
    if (!text.trim()) {
      setIsMissing(true);
      document.getElementById('prescriber-question')?.focus();
      return;
    }
    setProblem(undefined);
    try {
      const { told } = await ask({ prescription, question: text });
      if (told > 0) toast.success(`${doctor} was told in the app`);
      else
        toast.warning('Question saved, but nobody was told', {
          description: `It shows on the dashboard of ${doctor}. Call if it cannot wait.`,
          duration: 10_000,
        });
      onClose();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask prescriber</DialogTitle>
          <DialogDescription>
            {doctor} gets the question. The prescription waits until the answer is here.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4 text-sm">
          <div className="space-y-1">
            <p className="font-medium">
              {patient ? `${patient.first_name} ${patient.last_name}` : 'Patient not recorded'}{' '}
              <span className="identifier font-normal">{patient?.mrn}</span>
            </p>
            <PrescriptionItemLines items={prescription.items} />
          </div>
          <Field
            id="prescriber-question"
            label="Your question"
            error={isMissing && !text.trim() ? 'Write the question' : undefined}
          >
            <Textarea
              id="prescriber-question"
              rows={4}
              value={text}
              aria-required
              aria-invalid={isMissing && !text.trim()}
              aria-describedby={
                isMissing && !text.trim() ? 'prescriber-question-error' : undefined
              }
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          {problem && (
            <Alert variant="destructive">
              <OctagonAlert aria-hidden="true" />
              <AlertTitle>Not sent</AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isPending}>
              Send question
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
