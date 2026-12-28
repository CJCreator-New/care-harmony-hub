import { useState } from 'react';
import { OctagonAlert, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { NotSaved, OrderDialog } from '@/components/lab/OrderDialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useClearForScan, type RadiologyOrder } from '@/hooks/useRadiologyOrders';
import { CONTRAST_LABEL, imagingOf, MODALITY_LABEL, optionsOf } from './imaging';
import {
  checkPreScan,
  IMPLANTS,
  PREGNANCY_ANSWERS,
  questionsFor,
  unanswered,
  type Implant,
} from './preScan';

const YES_NO = [
  { value: 'no', label: 'No' },
  { value: 'yes', label: 'Yes' },
] as const;

function SafetyForm({ order, onClose }: { order: RadiologyOrder; onClose: () => void }) {
  const ordered = imagingOf(order);
  const [answers, setAnswers] = useState(() => unanswered(ordered));
  const set = (change: Partial<typeof answers>) => setAnswers((now) => ({ ...now, ...change }));
  const clearForScan = useClearForScan();

  const patient = {
    date_of_birth: order.patient?.date_of_birth ?? null,
    gender: order.patient?.gender ?? null,
  };
  const today = new Date();
  const ask = questionsFor(answers, patient, today);
  const { open, blockers, warnings, record } = checkPreScan(answers, patient, today);
  const allergies = order.patient?.allergies ?? [];

  const start = () => {
    if (!record) return;
    clearForScan.mutate(
      { order, answers: record },
      {
        onSuccess: () => {
          toast.success('Safety check saved. The scan can start.');
          onClose();
        },
      }
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Safety check before the scan</DialogTitle>
        <DialogDescription>Ask the patient. Every question needs an answer.</DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {ordered.clinicalIndication && (
          <p className="break-words text-muted-foreground">Reason: {ordered.clinicalIndication}</p>
        )}
        <p className="break-words font-medium">
          {allergies.length > 0
            ? `Allergies: ${allergies.join(', ')}`
            : 'No allergies on the record. Ask the patient.'}
        </p>
      </LabOrderSummary>

      <div className="space-y-5">
        <label htmlFor="scan-identity" className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox
            id="scan-identity"
            data-autofocus="true"
            className="mt-0.5"
            checked={answers.identityChecked}
            onCheckedChange={(checked) => set({ identityChecked: checked === true })}
          />
          I checked the name and MRN with the patient
        </label>

        {!ordered.modality && (
          <ChoiceGroup
            label="Which scan is this? The order does not say. *"
            columns={2}
            value={answers.modality}
            onValueChange={(modality) => set({ modality })}
            options={optionsOf(MODALITY_LABEL)}
          />
        )}
        {ask.contrast && !ordered.contrastProtocol && (
          <ChoiceGroup
            label="Which contrast? The order does not say. *"
            columns={2}
            value={answers.contrast}
            onValueChange={(contrast) => set({ contrast })}
            options={optionsOf(CONTRAST_LABEL)}
          />
        )}

        {ask.pregnancy && (
          <>
            <ChoiceGroup
              label="Could the patient be pregnant? *"
              value={answers.pregnancy}
              onValueChange={(pregnancy) => set({ pregnancy })}
              options={optionsOf(PREGNANCY_ANSWERS)}
            />
            <Field id="scan-lmp" label="First day of the last period (optional)">
              <Input
                id="scan-lmp"
                type="date"
                className="sm:max-w-52"
                value={answers.lmpDate}
                onChange={(event) => set({ lmpDate: event.target.value })}
              />
            </Field>
          </>
        )}

        {ask.kidneys && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="scan-egfr" label="Latest eGFR (mL/min/1.73 m²) *">
              <Input
                id="scan-egfr"
                inputMode="decimal"
                autoComplete="off"
                value={answers.egfr}
                onChange={(event) => set({ egfr: event.target.value })}
              />
            </Field>
            <Field id="scan-creatinine" label="Creatinine (mg/dL, optional)">
              <Input
                id="scan-creatinine"
                inputMode="decimal"
                autoComplete="off"
                value={answers.creatinine}
                onChange={(event) => set({ creatinine: event.target.value })}
              />
            </Field>
          </div>
        )}

        {ask.implants &&
          (Object.keys(IMPLANTS) as Implant[]).map((implant) => (
            <ChoiceGroup
              key={implant}
              label={`${IMPLANTS[implant]} *`}
              columns={2}
              value={answers.implants[implant]}
              onValueChange={(answer) =>
                set({ implants: { ...answers.implants, [implant]: answer } })
              }
              options={YES_NO}
            />
          ))}
      </div>

      {/* Directly above the button they block. */}
      {blockers.length > 0 && (
        <Alert variant="destructive">
          <OctagonAlert aria-hidden="true" />
          <AlertTitle>Do not scan</AlertTitle>
          <AlertDescription className="space-y-1">
            {blockers.map((blocker) => (
              <p key={blocker}>{blocker}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="space-y-1">
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </AlertDescription>
        </Alert>
      )}
      <NotSaved error={clearForScan.error} />

      <DialogFooter className="sm:items-center">
        {open.length > 0 && (
          <p id="scan-open" className="text-sm text-muted-foreground sm:mr-auto">
            Still to answer: {open.join(', ')}.
          </p>
        )}
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={start}
          disabled={!record}
          aria-describedby={open.length > 0 ? 'scan-open' : undefined}
          loading={clearForScan.isPending}
        >
          Save and start scan
        </Button>
      </DialogFooter>
    </>
  );
}

interface PreScanSafetyModalProps {
  order: RadiologyOrder | null;
  onClose: () => void;
}

export function PreScanSafetyModal({ order, onClose }: PreScanSafetyModalProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-xl">
      {(study) => <SafetyForm order={study} onClose={onClose} />}
    </OrderDialog>
  );
}
