import { useState } from 'react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { NotSaved } from '@/components/lab/OrderDialog';
import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCreateImagingOrder } from '@/hooks/useRadiologyOrders';
import type { Patient } from '@/lib/hooks/patients';
import type {
  AnatomicalRegion,
  ContrastProtocol,
  ImagingModality,
} from '@/lib/clinical/radiologyWorkflowRules';
import {
  CONTRAST_LABEL,
  MODALITY_LABEL,
  needsSide,
  optionsOf,
  REGION_LABEL,
  SIDES,
  usesContrast,
  type Side,
} from './imaging';

const PRIORITIES = [
  { value: 'normal', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
] as const;

function OrderForm({ onClose }: { onClose: () => void }) {
  const createOrder = useCreateImagingOrder();
  const [term, setTerm] = useState('');
  const [patient, setPatient] = useState<Patient | null>(null);
  const [modality, setModality] = useState<ImagingModality | ''>('');
  const [region, setRegion] = useState<AnatomicalRegion | ''>('');
  const [side, setSide] = useState<Side | ''>('');
  const [contrast, setContrast] = useState<ContrastProtocol | ''>('');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [reason, setReason] = useState('');

  const asksRegion = !!modality && modality !== 'mammography';
  const asksSide = needsSide(modality, region);
  const asksContrast = usesContrast(modality);
  const open = [
    !patient && 'patient',
    !modality && 'type of scan',
    asksRegion && !region && 'part of the body',
    asksSide && !side && 'side',
    asksContrast && !contrast && 'contrast',
    !reason.trim() && 'reason',
  ].filter((question): question is string => !!question);

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    if (open.length > 0 || !patient || !modality) return;
    createOrder.mutate(
      {
        patientId: patient.id,
        modality,
        anatomicalRegion: (asksRegion && region) || null,
        laterality: (asksSide && side) || null,
        contrastProtocol: (asksContrast && contrast) || 'none',
        clinicalIndication: reason,
        priority,
      },
      {
        onSuccess: (order) => {
          toast.success(`${order.test_name} ordered for ${fullName(patient)}.`, {
            description: 'It is on the radiology worklist now.',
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
              variant="outline"
              size="sm"
              type="button"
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

      <ChoiceGroup
        label="Type of scan *"
        columns={3}
        value={modality}
        onValueChange={setModality}
        options={optionsOf(MODALITY_LABEL)}
      />
      {asksRegion && (
        <Field id="img-region" label="Part of the body *">
          <Select value={region} onValueChange={(value) => setRegion(value as AnatomicalRegion)}>
            <SelectTrigger id="img-region">
              <SelectValue placeholder="Choose the part of the body" />
            </SelectTrigger>
            <SelectContent>
              {optionsOf(REGION_LABEL).map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {asksSide && (
        <ChoiceGroup
          label="Side *"
          columns={3}
          value={side}
          onValueChange={setSide}
          options={SIDES.map((value) => ({ value, label: value }))}
        />
      )}
      {asksContrast && (
        <ChoiceGroup
          label="Contrast *"
          columns={2}
          value={contrast}
          onValueChange={setContrast}
          options={optionsOf(CONTRAST_LABEL)}
        />
      )}
      <Field id="img-reason" label="Reason for the scan *">
        <Textarea
          id="img-reason"
          rows={3}
          placeholder="What you want to know, and what you have found so far"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <ChoiceGroup
        label="How soon?"
        columns={2}
        value={priority}
        onValueChange={setPriority}
        options={PRIORITIES}
      />

      <NotSaved error={createOrder.error} />
      <DialogFooter className="sm:items-center">
        {open.length > 0 && (
          <p id="img-open" className="text-sm text-muted-foreground sm:mr-auto">
            Still to fill in: {open.join(', ')}.
          </p>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={open.length > 0}
          aria-describedby={open.length > 0 ? 'img-open' : undefined}
          loading={createOrder.isPending}
        >
          Order scan
        </Button>
      </DialogFooter>
    </form>
  );
}

interface CreateImagingOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The form is made anew each time it opens, so no patient or region is left from the last order. */
export function CreateImagingOrderModal({ open, onOpenChange }: CreateImagingOrderModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Order a scan</DialogTitle>
          <DialogDescription>
            Radiology sees it at once and checks the patient before the scan.
          </DialogDescription>
        </DialogHeader>
        <OrderForm onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
