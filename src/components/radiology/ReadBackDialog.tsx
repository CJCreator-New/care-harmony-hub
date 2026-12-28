import { useId, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import {
  inMinutes,
  labResults,
  minutesSinceResult,
  READ_BACK_MINUTES,
} from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { NotSaved, OrderDialog } from '@/components/lab/OrderDialog';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useOrderingDoctor,
  useRecordReadBack,
  type LabOrderWithPatient,
} from '@/hooks/useLabOrders';

const ROLES = [
  { value: 'Doctor', label: 'Doctor' },
  { value: 'Nurse', label: 'Nurse' },
] as const;

const CHANNELS = [
  { value: 'Phone', label: 'By phone' },
  { value: 'In person', label: 'In person' },
] as const;

/** "12 min since the result", in red once the target has passed. */
export function MinutesSinceResult({ order }: { order: Parameters<typeof minutesSinceResult>[0] }) {
  const minutes = minutesSinceResult(order);
  const late = minutes > READ_BACK_MINUTES;
  return (
    <Badge variant={late ? 'destructive' : 'warning'} className="whitespace-normal">
      {inMinutes(minutes)} since the result{late && `, target ${READ_BACK_MINUTES} min`}
    </Badge>
  );
}

function ReadBackForm({
  order,
  onClose,
  children,
}: {
  order: LabOrderWithPatient;
  onClose: () => void;
  children?: ReactNode;
}) {
  const id = useId();
  const { data: doctor, isPending } = useOrderingDoctor(order.ordered_by);
  const record = useRecordReadBack();

  const [who, setWho] = useState<'ordering-doctor' | 'someone-else' | ''>('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'Doctor' | 'Nurse' | ''>('');
  const [channel, setChannel] = useState<'Phone' | 'In person' | ''>('');
  const [saidBack, setSaidBack] = useState(false);
  const [notes, setNotes] = useState('');

  const clinician =
    who === 'ordering-doctor' && doctor
      ? { clinicianName: `Dr ${fullName(doctor)}`, clinicianRole: 'Doctor' }
      : { clinicianName: name.trim(), clinicianRole: role };
  const open = [
    !(who && clinician.clinicianName.length > 1 && clinician.clinicianRole) && 'who read it back',
    !channel && 'how you reached them',
    !saidBack && 'the read-back',
  ].filter((question): question is string => !!question);

  const save = () =>
    record.mutate(
      {
        order,
        readBack: { ...clinician, communicationChannel: channel, notes: notes.trim() || null },
      },
      {
        onSuccess: ({ kind }) => {
          if (kind === 'error') {
            toast.warning('Read-back saved. The automatic messages could not be stopped.', {
              description: 'Another doctor may still get a message about this result.',
              duration: 12_000,
            });
          } else {
            toast.success(`Read-back by ${clinician.clinicianName} saved.`);
          }
          onClose();
        },
      }
    );

  const result = labResults(order).criticalSummary ?? order.result_notes;

  return (
    <>
      <DialogHeader>
        {/* Not the first text field: that is "Notes", at the end of the form. */}
        <DialogTitle tabIndex={-1} data-autofocus="true">
          Record the read-back
        </DialogTitle>
        <DialogDescription>
          Tell a doctor or nurse the result. Ask them to say the patient, the test and the result
          back to you.
        </DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {result && <p className="whitespace-pre-line break-words">{result}</p>}
        <div className="pt-1">
          <MinutesSinceResult order={order} />
        </div>
      </LabOrderSummary>
      {children}

      <div className="space-y-5">
        {isPending ? (
          <div role="status" aria-label="Loading the ordering doctor" className="space-y-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-11" />
          </div>
        ) : (
          <>
            {!doctor && (
              <Alert variant="warning">
                <AlertDescription>
                  The name of the ordering doctor could not be loaded. Choose “Someone else” and
                  type it.
                </AlertDescription>
              </Alert>
            )}
            <ChoiceGroup
              label="Who read it back? *"
              value={who}
              onValueChange={setWho}
              options={[
                ...(doctor
                  ? [
                      {
                        value: 'ordering-doctor' as const,
                        label: `Dr ${fullName(doctor)}, ordered this test`,
                        detail: doctor.phone
                          ? `Phone ${doctor.phone}`
                          : 'No phone number on the record',
                      },
                    ]
                  : []),
                { value: 'someone-else', label: 'Someone else' },
              ]}
            />
          </>
        )}

        {who === 'someone-else' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-name`} label="Name *">
              <Input
                id={`${id}-name`}
                autoComplete="off"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <ChoiceGroup
              label="Role *"
              columns={2}
              value={role}
              onValueChange={setRole}
              options={ROLES}
            />
          </div>
        )}

        <ChoiceGroup
          label="How did you reach them? *"
          columns={2}
          value={channel}
          onValueChange={setChannel}
          options={CHANNELS}
        />

        <div className="flex items-start gap-3">
          <Checkbox
            id={`${id}-said-back`}
            className="mt-0.5"
            checked={saidBack}
            onCheckedChange={(checked) => setSaidBack(checked === true)}
          />
          <Label htmlFor={`${id}-said-back`} className="font-normal leading-normal">
            They said the patient, the test and the result back to me, and it was right
          </Label>
        </div>

        <Field id={`${id}-notes`} label="Notes (optional)">
          <Textarea
            id={`${id}-notes`}
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </div>

      <NotSaved error={record.error} />
      <DialogFooter className="sm:items-center">
        {open.length > 0 && (
          <p id={`${id}-open`} className="text-sm text-muted-foreground sm:mr-auto">
            Still to answer: {open.join(', ')}.
          </p>
        )}
        <Button variant="outline" onClick={onClose}>
          Not yet
        </Button>
        <Button
          onClick={save}
          disabled={open.length > 0}
          aria-describedby={open.length > 0 ? `${id}-open` : undefined}
          loading={record.isPending}
        >
          Save read-back
        </Button>
      </DialogFooter>
    </>
  );
}

interface ReadBackDialogProps {
  order: LabOrderWithPatient | null;
  onClose: () => void;
  /** More about this result, such as who was messaged so far. Shown under the summary. */
  children?: ReactNode;
}

/**
 * A critical result is finished when a doctor or nurse has said it back. The one dialog for the
 * laboratory and for imaging.
 */
export function ReadBackDialog({ order, onClose, children }: ReadBackDialogProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-xl">
      {(critical) => (
        <ReadBackForm order={critical} onClose={onClose}>
          {children}
        </ReadBackForm>
      )}
    </OrderDialog>
  );
}
