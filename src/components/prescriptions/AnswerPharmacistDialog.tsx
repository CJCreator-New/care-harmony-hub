import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { TriangleAlert } from 'lucide-react';

import type { PrescriptionDraft } from '@/components/consultations/finishVisit';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { parseThread } from '@/lib/clinical/prescriptionThread';
import { getRoleLabel } from '@/types/rbac';
import { toOrderItems, useOrderSafety, usePatientClinicalContext } from '@/modules/order-safety';
import { MedicineForm } from './MedicineForm';
import { missingFrom, tidyDuration } from './medicine';
import { OrderSafetyPanel } from './OrderSafetyPanel';
import {
  useAnswerPharmacist,
  type AskedPrescription,
  type PrescribedMedicine,
} from './pharmacistQuestions';

interface AnswerPharmacistDialogProps {
  prescription: AskedPrescription;
  onClose: () => void;
}

const asDraft = (item: PrescribedMedicine): PrescriptionDraft => ({
  medication_id: item.medication_id,
  medication_name: item.medication_name,
  dosage: item.dosage ?? '',
  frequency: item.frequency ?? '',
  duration: item.duration ?? '',
  quantity: item.quantity,
  instructions: item.instructions ?? '',
});

/** The doctor reads the question, then answers in words, changes a medicine, or both. */
export function AnswerPharmacistDialog({ prescription, onClose }: AnswerPharmacistDialogProps) {
  const { patient, items } = prescription;
  const thread = parseThread(prescription.notes);
  const [edits, setEdits] = useState<Record<string, PrescriptionDraft>>({});
  const [answer, setAnswer] = useState('');
  const [showMissing, setShowMissing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { mutateAsync: send, isPending } = useAnswerPharmacist();
  const [isSending, setIsSending] = useState(false);

  // The whole prescription is checked again, with the changes in it, as strictly as a new one.
  const isEditing = Object.keys(edits).length > 0;
  const orderItems = useMemo(
    () =>
      isEditing
        ? toOrderItems(
            items.map((item) => edits[item.id] ?? asDraft(item)),
            'rx'
          )
        : [],
    [edits, isEditing, items]
  );
  const context = usePatientClinicalContext({
    patientId: prescription.patient_id,
    excludePrescriptionId: prescription.id,
  });
  const safety = useOrderSafety({
    patient: context.context,
    items: orderItems,
    actingRole: 'doctor',
    enabled: isEditing,
    isContextLoading: context.isLoading,
    contextError: context.loadError,
    debounceMs: 400,
  });

  const isIncomplete = Object.values(edits).some(
    (medicine) => Object.keys(missingFrom(medicine)).length > 0
  );
  const isBlocked = isEditing && !safety.canProceed;

  const submit = async (status: 'pending' | 'cancelled') => {
    if (isSending) return;
    const isCancelling = status === 'cancelled';
    if (!isCancelling && isIncomplete) {
      setShowMissing(true);
      return;
    }
    setProblem(null);
    setIsSending(true);
    try {
      await send({
        prescription,
        status,
        text: answer,
        // A cancelled prescription keeps the medicines it had.
        changes: isCancelling
          ? []
          : items
              .filter((item) => edits[item.id])
              .map((before) => ({
                before,
                after: {
                  ...edits[before.id],
                  duration: tidyDuration(edits[before.id].duration),
                },
              })),
        ...(!isCancelling &&
          isEditing && {
            // Checks once more and records every override. It throws when something is not cleared.
            safety: {
              receipt: await safety.clearAndSign('DOCTOR_PRESCRIBE'),
              findings: safety.findings,
            },
          }),
      });
      onClose();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setIsSending(false);
    }
  };
  const isBusy = isSending || isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && !isBusy && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Answer the pharmacist</DialogTitle>
          <DialogDescription>
            {patient
              ? `${patient.first_name} ${patient.last_name}, ${patient.mrn ?? 'no MRN'}. `
              : ''}
            The pharmacy does not dispense until you answer.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <section aria-label="Question" className="rounded-lg bg-muted p-3 text-sm">
            {thread.messages.length > 0 ? (
              <ul className="space-y-2">
                {thread.messages.map((message, index) => (
                  <li key={index}>
                    <p className="text-muted-foreground">
                      {getRoleLabel(message.role)}
                      {message.at && `, ${format(message.at, 'd MMM, HH:mm')}`}
                    </p>
                    <p className="break-words">{message.text}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="whitespace-pre-line break-words">
                {thread.note || 'The pharmacist did not write a question. Call the pharmacy.'}
              </p>
            )}
          </section>

          <ul aria-label="Medicines on this prescription" className="divide-y border-y">
            {items.map((item) => {
              const edited = edits[item.id];
              const keep = () => setEdits(({ [item.id]: _dropped, ...others }) => others);
              return (
                <li key={item.id} className="space-y-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="min-w-0">
                      <p className="font-medium">{item.medication_name}</p>
                      <p className="text-sm text-muted-foreground">
                        {[item.dosage || 'No dose written', item.frequency, item.duration]
                          .filter(Boolean)
                          .join(', ')}
                        {item.quantity ? `. Quantity ${item.quantity}` : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() =>
                        edited ? keep() : setEdits({ ...edits, [item.id]: asDraft(item) })
                      }
                    >
                      {edited ? 'Keep as it was' : 'Change'}
                      <span className="sr-only"> {item.medication_name}</span>
                    </Button>
                  </div>
                  {edited && (
                    <MedicineForm
                      value={edited}
                      onChange={(next) => setEdits((now) => ({ ...now, [item.id]: next }))}
                      errors={showMissing ? missingFrom(edited) : undefined}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          {isEditing && <OrderSafetyPanel safety={safety} />}

          <div className="space-y-2">
            <Label htmlFor="pharmacist-answer">Your answer</Label>
            <Textarea
              id="pharmacist-answer"
              rows={3}
              value={answer}
              aria-describedby="pharmacist-answer-hint"
              onChange={(e) => setAnswer(e.target.value)}
            />
            <p id="pharmacist-answer-hint" className="text-sm text-muted-foreground">
              Changes you make above are written out for the pharmacist.
            </p>
          </div>

          {problem && (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            className="text-destructive sm:mr-auto"
            disabled={isBusy || !answer.trim()}
            onClick={() => submit('cancelled')}
          >
            Cancel the prescription
          </Button>
          <Button variant="outline" onClick={onClose} disabled={isBusy}>
            Close
          </Button>
          <Button
            onClick={() => submit('pending')}
            loading={isBusy}
            disabled={isBlocked || (!isEditing && !answer.trim())}
          >
            Send to the pharmacy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
