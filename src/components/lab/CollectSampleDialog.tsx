import { useId, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { CONTAINERS, orderNoteOf, sampleFor, SPECIMENS } from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { OrderDialog } from '@/components/lab/OrderDialog';
import { StepFooter } from '@/components/lab/StepFooter';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCollectSample, type LabOrderWithPatient } from '@/hooks/useLabOrders';

/** No 0/O and 1/I, because people copy this number by hand. */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** For a tube without a barcode: "S2812-7KQ4M". */
const newSampleNumber = () =>
  `S${format(new Date(), 'ddMM')}-${Array.from(
    crypto.getRandomValues(new Uint8Array(5)),
    (byte) => LETTERS[byte % LETTERS.length]
  ).join('')}`;

interface CollectSampleDialogProps {
  order: LabOrderWithPatient | null;
  onClose: () => void;
}

export function CollectSampleDialog({ order, onClose }: CollectSampleDialogProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-xl">
      {(toCollect) => <CollectForm order={toCollect} onClose={onClose} />}
    </OrderDialog>
  );
}

function CollectForm({ order, onClose }: { order: LabOrderWithPatient; onClose: () => void }) {
  const id = useId();
  const collect = useCollectSample();
  const usual = sampleFor(order.test_name);
  const [specimen, setSpecimen] = useState(usual?.specimen ?? '');
  const [container, setContainer] = useState(usual?.container ?? '');
  const [barcode, setBarcode] = useState('');
  const [site, setSite] = useState('');
  const [isPatientChecked, setIsPatientChecked] = useState(false);
  const [ownNumber] = useState(newSampleNumber);
  const number = barcode.trim() || ownNumber;
  const note = orderNoteOf(order);

  const save = () =>
    collect.mutate(
      {
        order,
        sample: {
          specimenType: specimen,
          containerType: container,
          barcode: number,
          collectionSite: site,
        },
      },
      {
        onSuccess: () => {
          toast.success(`Sample collected: ${order.test_name}`, {
            description: `Sample number ${number}`,
          });
          onClose();
        },
      }
    );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Collect sample</DialogTitle>
        <DialogDescription>
          Label the tube before you leave the patient. The laboratory finds the sample by its
          number.
        </DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {note && <p className="break-words">Doctor’s note: {note}</p>}
        {order.collection_notes && (
          <p className="break-words font-medium text-destructive">{order.collection_notes}</p>
        )}
      </LabOrderSummary>

      <div className="space-y-5">
        {!usual && (
          <Alert variant="warning">
            <AlertDescription>
              The app does not know the tube for this test. Choose it from your own test list.
            </AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            id={`${id}-specimen`}
            label="Sample *"
            placeholder="Choose the sample"
            value={specimen}
            onValueChange={setSpecimen}
            options={SPECIMENS}
          />
          <Choice
            id={`${id}-container`}
            label="Tube or container *"
            placeholder="Choose the tube"
            value={container}
            onValueChange={setContainer}
            options={CONTAINERS}
          />
        </div>
        {usual && container !== usual.container && (
          <Alert variant="warning">
            <AlertDescription>
              This test is usually taken in: {usual.container}. In the wrong tube the sample will be
              rejected.
            </AlertDescription>
          </Alert>
        )}

        <Field id={`${id}-barcode`} label="Barcode on the tube">
          <Input
            id={`${id}-barcode`}
            autoComplete="off"
            className="font-mono"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            aria-describedby={`${id}-barcode-hint`}
          />
          <p id={`${id}-barcode-hint`} className="text-sm text-muted-foreground">
            Scan or type it. No barcode? Leave this empty and write{' '}
            <span className="identifier font-medium text-foreground">{ownNumber}</span> on the tube.
          </p>
        </Field>

        <Field id={`${id}-site`} label="Where it was taken (optional)">
          <Input
            id={`${id}-site`}
            autoComplete="off"
            placeholder="Left arm, central line"
            value={site}
            onChange={(event) => setSite(event.target.value)}
          />
        </Field>

        <div className="flex items-start gap-3">
          <Checkbox
            id={`${id}-patient`}
            className="mt-0.5"
            checked={isPatientChecked}
            onCheckedChange={(checked) => setIsPatientChecked(checked === true)}
          />
          <Label htmlFor={`${id}-patient`} className="font-normal leading-normal">
            I compared the name and MRN with the patient or the wristband, and the tube has this
            patient’s label
          </Label>
        </div>
      </div>

      <StepFooter
        error={collect.error}
        onCancel={onClose}
        missing={[
          !specimen && 'the sample',
          !container && 'the tube',
          !isPatientChecked && 'the check of the patient',
        ].filter((question): question is string => !!question)}
      >
        {(props) => (
          <Button {...props} onClick={save} loading={collect.isPending}>
            Save sample
          </Button>
        )}
      </StepFooter>
    </>
  );
}

interface ChoiceProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly string[];
}

function Choice({ id, label, placeholder, value, onValueChange, options }: ChoiceProps) {
  return (
    <Field id={id} label={label}>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
