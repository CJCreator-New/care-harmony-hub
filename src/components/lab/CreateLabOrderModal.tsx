import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { IMAGING_CATEGORY, categoryFor } from '@/components/lab/labOrder';
import { StepFooter } from '@/components/lab/StepFooter';
import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import type { Patient } from '@/lib/hooks/patients';

const PRIORITIES = [
  { value: 'normal', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'emergency', label: 'STAT' },
] as const;

function OrderForm({ onClose }: { onClose: () => void }) {
  const { hospital, profile } = useAuth();
  const createOrder = useCreateLabOrder();
  const [term, setTerm] = useState('');
  const [patient, setPatient] = useState<Patient | null>(null);
  const [test, setTest] = useState('');
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]['value']>('normal');
  const [note, setNote] = useState('');
  const isScan = categoryFor(test) === IMAGING_CATEGORY;

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!patient || !test.trim() || isScan || !hospital || !profile) return;
    createOrder.mutate(
      {
        hospital_id: hospital.id,
        patient_id: patient.id,
        ordered_by: profile.id,
        test_name: test.trim(),
        priority,
        status: 'pending',
        result_notes: note.trim() || null,
      },
      {
        onSuccess: (order) => {
          toast.success(`${order.test_name} ordered for ${fullName(patient)}`, {
            description: 'It is on the laboratory’s list now.',
          });
          onClose();
        },
      }
    );
  };

  return (
    <form onSubmit={send} className="contents">
      <section aria-label="Patient" className="space-y-2">
        <p className="text-sm font-medium">Patient *</p>
        {patient ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted px-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="break-words font-medium">{fullName(patient)}</p>
              <PatientFacts patient={patient} />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Change patient"
              onClick={() => setPatient(null)}
            >
              Change
            </Button>
          </div>
        ) : (
          <PatientSearch term={term} onTermChange={setTerm} onChoose={setPatient} />
        )}
      </section>

      <Field id="lab-test" label="Test *">
        <Input
          id="lab-test"
          autoComplete="off"
          placeholder="Serum potassium"
          value={test}
          onChange={(event) => setTest(event.target.value)}
          aria-describedby={isScan ? 'lab-test-scan' : undefined}
        />
        {isScan && (
          <p id="lab-test-scan" role="status" className="text-sm">
            This is a scan. Order it in{' '}
            <Link to="/radiology" className="font-medium text-primary underline underline-offset-4">
              Radiology
            </Link>
            , which also asks about contrast and the side.
          </p>
        )}
      </Field>

      <ChoiceGroup
        label="How soon?"
        columns={3}
        value={priority}
        onValueChange={setPriority}
        options={PRIORITIES}
      />

      <Field id="lab-note" label="Note for the laboratory (optional)">
        <Textarea
          id="lab-note"
          rows={2}
          placeholder="What you want to know, or a medicine that changes the result"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>

      <StepFooter
        error={createOrder.error}
        onCancel={onClose}
        missing={[
          !patient && 'the patient',
          !test.trim() && 'the test',
          isScan && 'a test that is not a scan',
        ].filter((question): question is string => !!question)}
      >
        {(props) => (
          <Button {...props} type="submit" loading={createOrder.isPending}>
            Send order
          </Button>
        )}
      </StepFooter>
    </form>
  );
}

interface CreateLabOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The form is made anew each time it opens, so no patient or test is left from the last order. */
export function CreateLabOrderModal({ open, onOpenChange }: CreateLabOrderModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New lab order</DialogTitle>
          <DialogDescription>
            For a test outside a consultation. The laboratory gets a notice at once.
          </DialogDescription>
        </DialogHeader>
        <OrderForm onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
