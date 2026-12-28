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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { DischargePatient, ReasonField } from './DischargeDialogParts';

export interface MedicationReconciliationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workflow: any;
  onApprove: (workflowId: string, metadata: Record<string, unknown>) => Promise<void>;
  onReject: (
    workflowId: string,
    reason: string,
    rejectionType: 'clinical' | 'administrative'
  ) => Promise<void>;
  isLoading?: boolean;
}

interface InpatientMedItem {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  action: 'continue' | 'discontinue';
  notes: string;
}

interface DischargePrescriptionItem {
  id: string;
  name: string;
  dosage: string;
  instructions: string;
  fulfillment: 'in_house' | 'external';
}

interface InFlightOrderItem {
  orderId: string;
  orderType: 'lab' | 'medication';
  name: string;
  action: 'cancel' | 'await' | 'outpatient_followup';
  notes: string;
}

export function MedicationReconciliationModal({
  open,
  onOpenChange,
  workflow,
  onApprove,
  onReject,
  isLoading = false,
}: MedicationReconciliationModalProps) {
  // Inpatient active MAR medications state
  const [inpatientMeds, setInpatientMeds] = useState<InpatientMedItem[]>([
    {
      id: 'med-1',
      name: 'Furosemide (Lasix)',
      dosage: '40mg IV',
      frequency: 'BID',
      action: 'discontinue',
      notes: 'Transition to oral Torsemide on discharge',
    },
    {
      id: 'med-2',
      name: 'Enoxaparin (Lovenox)',
      dosage: '40mg SubQ',
      frequency: 'Daily (DVT Prophylaxis)',
      action: 'discontinue',
      notes: 'Discontinue prophylaxis on ambulation at home',
    },
    {
      id: 'med-3',
      name: 'Lisinopril',
      dosage: '10mg Oral',
      frequency: 'Daily',
      action: 'continue',
      notes: 'Continue home chronic dosing',
    },
  ]);

  // Take-home discharge prescriptions
  const [dischargePrescriptions, setDischargePrescriptions] = useState<DischargePrescriptionItem[]>(
    [
      {
        id: 'rx-1',
        name: 'Torsemide (Demadex)',
        dosage: '20mg Oral',
        instructions: 'Take 1 tablet daily every morning. Weigh daily.',
        fulfillment: 'in_house',
      },
      {
        id: 'rx-2',
        name: 'Carvedilol (Coreg)',
        dosage: '6.25mg Oral',
        instructions: 'Take 1 tablet BID with food. Monitor pulse.',
        fulfillment: 'in_house',
      },
      {
        id: 'rx-3',
        name: 'Potassium Chloride ER',
        dosage: '20 mEq',
        instructions: 'Take 1 tablet daily with meal.',
        fulfillment: 'external',
      },
    ]
  );

  // In-flight active orders
  const [inFlightOrders, setInFlightOrders] = useState<InFlightOrderItem[]>([
    {
      orderId: 'inflight-1',
      orderType: 'lab',
      name: 'Repeat Serum Electrolytes (K+)',
      action: 'await',
      notes: 'Specimen in lab; wait for result before pharmacy sign-off',
    },
    {
      orderId: 'inflight-2',
      orderType: 'medication',
      name: 'IV Potassium Chloride Infusion',
      action: 'cancel',
      notes: 'Cancelled due to impending discharge',
    },
  ]);

  const [pharmacistNotes, setPharmacistNotes] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectionType, setRejectionType] = useState<'clinical' | 'administrative'>('clinical');

  useEffect(() => {
    if (open) {
      setShowRejectForm(false);
      setRejectReason('');
      setPharmacistNotes('');
    }
  }, [open]);

  if (!workflow) return null;

  const handleToggleInpatientAction = (id: string, action: 'continue' | 'discontinue') => {
    setInpatientMeds((prev) => prev.map((m) => (m.id === id ? { ...m, action } : m)));
  };

  const handleFulfillmentChange = (id: string, fulfillment: 'in_house' | 'external') => {
    setDischargePrescriptions((prev) =>
      prev.map((rx) => (rx.id === id ? { ...rx, fulfillment } : rx))
    );
  };

  const handleInFlightActionChange = (
    orderId: string,
    action: 'cancel' | 'await' | 'outpatient_followup'
  ) => {
    setInFlightOrders((prev) =>
      prev.map((ord) => (ord.orderId === orderId ? { ...ord, action } : ord))
    );
  };

  const handleConfirmApprove = async () => {
    const reconciliationPayload: Record<string, unknown> = {
      inpatientMeds,
      dischargePrescriptions,
      inFlightOrders,
      pharmacistNotes:
        pharmacistNotes.trim() || 'Medication reconciliation completed without contraindications.',
      reconciledAt: new Date().toISOString(),
    };

    await onApprove(workflow.id, {
      medicationReconciliation: reconciliationPayload,
    });
  };

  const handleConfirmReject = async () => {
    if (rejectReason.trim().length < 5) {
      toast.error('Enter a substantive rejection reason (at least 5 characters).');
      return;
    }

    await onReject(workflow.id, rejectReason.trim(), rejectionType);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {showRejectForm ? 'Return discharge to the doctor' : 'Reconcile discharge medications'}
          </DialogTitle>
          <DialogDescription>
            {showRejectForm
              ? 'Document clinical drug interaction, contraindication, or discrepancy requiring the attending physician to alter orders.'
              : 'Compare inpatient medications with the new prescriptions, and resolve orders still in progress.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <DischargePatient
            patientId={workflow.patient_id}
            facts={[
              {
                label: 'Discharge diagnosis',
                value: workflow.metadata?.clinicalSummary?.dischargeDiagnosis || 'Not recorded',
              },
              {
                label: 'Going to',
                value: (
                  workflow.metadata?.clinicalSummary?.dischargeDisposition || 'Not recorded'
                ).replace(/_/g, ' '),
              },
            ]}
          />

          {!showRejectForm ? (
            <>
              <Alert variant="warning">
                <TriangleAlert />
                <AlertDescription className="mb-0.5 font-semibold">
                  These lists are examples, not this patient's record
                </AlertDescription>
                <AlertDescription>
                  The medications and orders below are the same for every patient. Check the
                  patient's chart before you approve.
                </AlertDescription>
              </Alert>

              <section aria-labelledby="inpatient-meds" className="space-y-2">
                <h3 id="inpatient-meds" className="text-base font-semibold">
                  Inpatient medications
                </h3>
                <ul className="divide-y rounded-xl border">
                  {inpatientMeds.map((med) => (
                    <li
                      key={med.id}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56 text-sm">
                        <p className="break-words font-semibold">{med.name}</p>
                        <p>
                          <span className="identifier text-base font-semibold">{med.dosage}</span>{' '}
                          {med.frequency}
                        </p>
                        <p className="text-muted-foreground">{med.notes}</p>
                      </div>
                      <SegmentedControl
                        label={`${med.name} at discharge`}
                        value={med.action}
                        onValueChange={(action) => handleToggleInpatientAction(med.id, action)}
                        options={[
                          { value: 'continue', label: 'Continue' },
                          { value: 'discontinue', label: 'Discontinue' },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="take-home-meds" className="space-y-2">
                <h3 id="take-home-meds" className="text-base font-semibold">
                  Take-home prescriptions
                </h3>
                <ul className="divide-y rounded-xl border">
                  {dischargePrescriptions.map((rx) => (
                    <li
                      key={rx.id}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56 text-sm">
                        <p className="break-words font-semibold">{rx.name}</p>
                        <p className="identifier text-base font-semibold">{rx.dosage}</p>
                        <p className="text-muted-foreground">{rx.instructions}</p>
                      </div>
                      <SegmentedControl
                        label={`Where ${rx.name} is dispensed`}
                        value={rx.fulfillment}
                        onValueChange={(value) => handleFulfillmentChange(rx.id, value)}
                        options={[
                          { value: 'in_house', label: 'Hospital pharmacy' },
                          { value: 'external', label: 'Outside pharmacy' },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-labelledby="open-orders" className="space-y-2">
                <h3 id="open-orders" className="text-base font-semibold">
                  Orders still in progress
                </h3>
                <ul className="divide-y rounded-xl border">
                  {inFlightOrders.map((ord) => (
                    <li
                      key={ord.orderId}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-56 text-sm">
                        <p className="break-words font-semibold">{ord.name}</p>
                        <p>{ord.orderType === 'lab' ? 'Lab order' : 'Medication order'}</p>
                        <p className="text-muted-foreground">{ord.notes}</p>
                      </div>
                      <Select
                        value={ord.action}
                        onValueChange={(val: 'cancel' | 'await' | 'outpatient_followup') =>
                          handleInFlightActionChange(ord.orderId, val)
                        }
                      >
                        <SelectTrigger
                          className="w-full sm:w-64"
                          aria-label={`${ord.name} before discharge`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cancel">Cancel order</SelectItem>
                          <SelectItem value="await">Await stat result</SelectItem>
                          <SelectItem value="outpatient_followup">
                            Convert to outpatient follow-up
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </li>
                  ))}
                </ul>
              </section>

              <div className="space-y-2">
                <Label htmlFor="pharm-notes">Pharmacist sign-off notes</Label>
                <Textarea
                  id="pharm-notes"
                  value={pharmacistNotes}
                  onChange={(e) => setPharmacistNotes(e.target.value)}
                  rows={3}
                  aria-describedby="pharm-notes-hint"
                />
                <p id="pharm-notes-hint" className="text-sm text-muted-foreground">
                  Left empty, this is sent as "Medication reconciliation completed without
                  contraindications."
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium" aria-hidden="true">
                  Type of return
                </p>
                <SegmentedControl
                  label="Type of return"
                  value={rejectionType}
                  onValueChange={setRejectionType}
                  options={[
                    { value: 'clinical', label: 'Clinical' },
                    { value: 'administrative', label: 'Administrative' },
                  ]}
                />
              </div>
              <ReasonField
                id="pharm-reject-reason"
                label="Return rationale"
                value={rejectReason}
                onValueChange={setRejectReason}
                example="Home drug Lisinopril contraindicated with acute renal elevation (Cr 2.1). Doctor must review and adjust discharge ACE-inhibitor."
              />
            </>
          )}
        </div>

        {!showRejectForm ? (
          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              className="text-destructive"
              onClick={() => setShowRejectForm(true)}
              disabled={isLoading}
            >
              Return to the doctor
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button type="button" onClick={handleConfirmApprove} loading={isLoading}>
                Approve reconciliation
              </Button>
            </div>
          </DialogFooter>
        ) : (
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowRejectForm(false)}
              disabled={isLoading}
            >
              Back to reconciliation
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmReject}
              loading={isLoading}
              disabled={rejectReason.trim().length < 5}
            >
              Return to the doctor
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
