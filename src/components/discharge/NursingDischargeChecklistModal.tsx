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
import { LockKeyhole } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { usePatient } from '@/lib/hooks/patients';
import { toast } from 'sonner';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { DischargePatient, ReasonField } from './DischargeDialogParts';
import { isReleaseLocked, RELEASE_LOCKED } from './releaseLock';

export interface NursingDischargeChecklistModalProps {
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

export function NursingDischargeChecklistModal({
  open,
  onOpenChange,
  workflow,
  onApprove,
  onReject,
  isLoading = false,
}: NursingDischargeChecklistModalProps) {
  const { data: patient } = usePatient(workflow?.patient_id || '');

  // 7 Critical Nursing Safety Gates
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [linesRemoved, setLinesRemoved] = useState(false);
  const [foleyRemoved, setFoleyRemoved] = useState(false);
  const [vitalsStable, setVitalsStable] = useState(false);
  const [dischargeNEWS2, setDischargeNEWS2] = useState('0');
  const [educationCompleted, setEducationCompleted] = useState(false);
  const [paperworkHandedOver, setPaperworkHandedOver] = useState(false);
  const [transportArranged, setTransportArranged] = useState(false);
  const [bedMarkedCleaning, setBedMarkedCleaning] = useState(true);
  const [nurseNotes, setNurseNotes] = useState('');

  // Clinical Deterioration Rollback form
  const [showDeteriorationForm, setShowDeteriorationForm] = useState(false);
  const [deteriorationReason, setDeteriorationReason] = useState('');

  useEffect(() => {
    if (open) {
      setLinesRemoved(false);
      setFoleyRemoved(false);
      setVitalsStable(false);
      setDischargeNEWS2('0');
      setEducationCompleted(false);
      setPaperworkHandedOver(false);
      setTransportArranged(false);
      setBedMarkedCleaning(true);
      setNurseNotes('');
      setShowDeteriorationForm(false);
      setDeteriorationReason('');
    }
  }, [open]);

  if (!workflow) return null;

  const allGatesPassed =
    linesRemoved &&
    foleyRemoved &&
    vitalsStable &&
    educationCompleted &&
    paperworkHandedOver &&
    transportArranged;

  const news2 = parseInt(dischargeNEWS2, 10);
  const news2Blocks = isNaN(news2) || news2 > 4;

  const gates = [
    {
      id: 'lines-removed',
      checked: linesRemoved,
      onChange: setLinesRemoved,
      title: 'Invasive lines removed',
      detail:
        'Peripheral IV cannula, arterial lines, or central catheters removed; insertion sites inspected with dry sterile pressure dressing intact.',
    },
    {
      id: 'foley-removed',
      checked: foleyRemoved,
      onChange: setFoleyRemoved,
      title: 'Catheters and drains cleared',
      detail:
        'Foley catheter or surgical drains removed without trauma (or caregiver demonstrated sterile home drainage management).',
    },
    {
      id: 'vitals-stable',
      checked: vitalsStable,
      onChange: setVitalsStable,
      title: 'Discharge vital signs verified',
      detail: 'Patient afebrile, normotensive, SpO2 >= 95% on room air, alert and oriented.',
    },
    {
      id: 'education-done',
      checked: educationCompleted,
      onChange: setEducationCompleted,
      title: 'Teach-back patient education',
      detail:
        'Medication administration schedule, dietary restrictions, wound care, and warning symptoms for immediate ER return reviewed.',
    },
    {
      id: 'paperwork-done',
      checked: paperworkHandedOver,
      onChange: setPaperworkHandedOver,
      title: 'Discharge packet handover',
      detail:
        'Signed discharge summary, outpatient prescriptions, and follow-up appointment slip provided in hand.',
    },
    {
      id: 'transport-done',
      checked: transportArranged,
      onChange: setTransportArranged,
      title: 'Safe escort and transport',
      detail:
        'Accompanied via wheelchair / ambulatory escort with confirmed family or medical transit pickup.',
    },
  ];
  const gatesLeft = gates.filter((gate) => !gate.checked).length;

  const handleConfirmApprove = async (dischargeReason: string) => {
    if (!allGatesPassed) {
      toast.error('All physical nursing safety gates must be completed prior to discharge.');
      return;
    }

    const news2Num = parseInt(dischargeNEWS2, 10);
    if (isNaN(news2Num) || news2Num > 4) {
      toast.error('Patient discharge NEWS2 score must be <= 4 for safe unmonitored discharge.');
      return;
    }

    const checklistPayload: Record<string, unknown> = {
      linesRemoved,
      foleyRemoved,
      vitalsStable,
      dischargeNEWS2: news2Num,
      educationCompleted,
      paperworkHandedOver,
      transportArranged,
      bedMarkedCleaning,
      nurseNotes:
        nurseNotes.trim() ||
        'Physical discharge safety checklist completed. Patient discharged home in stable condition.',
      completedAt: new Date().toISOString(),
      // Reason captured by the confirmation dialog (required, audited with the transition).
      dischargeConfirmationReason: dischargeReason,
    };

    await onApprove(workflow.id, {
      nursingChecklist: checklistPayload,
    });
  };

  const handleConfirmDeteriorationRollback = async () => {
    if (deteriorationReason.trim().length < 5) {
      toast.error('Document specific clinical deterioration findings (at least 5 characters).');
      return;
    }

    // Direct rollback to Doctor
    await onReject(workflow.id, deteriorationReason.trim(), 'clinical');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {showDeteriorationForm
              ? 'Clinical deterioration: abort discharge'
              : 'Final discharge safety checklist'}
          </DialogTitle>
          <DialogDescription>
            {showDeteriorationForm
              ? 'If the patient spikes a fever, experiences acute chest pain, desaturates, or becomes hemodynamically unstable, immediately abort discharge and return the case to the attending physician.'
              : 'Check each item at the bedside before the patient leaves. All six are required.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <DischargePatient
            patientId={workflow.patient_id}
            facts={[
              {
                label: 'Pharmacy clearance',
                value: workflow.pharmacy_cleared ? 'Cleared' : 'Not recorded',
              },
              {
                label: 'Billing clearance',
                value: workflow.billing_cleared ? 'Cleared' : 'Not recorded',
              },
            ]}
          />

          {isReleaseLocked(workflow) && (
            <Alert variant="warning">
              <LockKeyhole />
              <AlertDescription>{RELEASE_LOCKED}</AlertDescription>
            </Alert>
          )}

          {!showDeteriorationForm ? (
            <>
              <fieldset>
                <legend className="mb-2 text-base font-semibold">Before the patient leaves</legend>
                <ul className="divide-y rounded-xl border">
                  {gates.map((gate) => (
                    <li key={gate.id}>
                      <label
                        htmlFor={gate.id}
                        className="flex cursor-pointer items-start gap-3 px-4 py-3"
                      >
                        <Checkbox
                          id={gate.id}
                          checked={gate.checked}
                          onCheckedChange={(c) => gate.onChange(Boolean(c))}
                          className="mt-0.5"
                        />
                        <span className="min-w-0 text-sm">
                          <span className="block font-semibold">{gate.title}</span>
                          <span className="block text-muted-foreground">{gate.detail}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>

              <div className="space-y-2">
                <Label htmlFor="discharge-news2">Discharge NEWS2 score *</Label>
                <Input
                  id="discharge-news2"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="20"
                  value={dischargeNEWS2}
                  onChange={(e) => setDischargeNEWS2(e.target.value)}
                  className="h-12 w-28 text-lg font-semibold tabular-nums touch:h-12"
                  aria-invalid={news2Blocks || undefined}
                  aria-describedby="discharge-news2-note"
                />
                <p
                  id="discharge-news2-note"
                  aria-live="polite"
                  className={
                    news2Blocks
                      ? 'text-sm font-medium text-destructive'
                      : 'text-sm text-muted-foreground'
                  }
                >
                  {news2Blocks
                    ? 'Patient discharge NEWS2 score must be <= 4 for safe unmonitored discharge.'
                    : 'Must be 4 or lower.'}
                </p>
              </div>

              <label
                htmlFor="bed-cleaning"
                className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
              >
                <Checkbox
                  id="bed-cleaning"
                  checked={bedMarkedCleaning}
                  onCheckedChange={(c) => setBedMarkedCleaning(Boolean(c))}
                />
                Mark the bed as needing cleaning
              </label>

              <div className="space-y-2">
                <Label htmlFor="nurse-discharge-notes">Nursing notes</Label>
                <Textarea
                  id="nurse-discharge-notes"
                  value={nurseNotes}
                  onChange={(e) => setNurseNotes(e.target.value)}
                  placeholder="Walked to vehicle with daughter. Dressing clean and intact."
                  rows={3}
                  aria-describedby="nurse-discharge-notes-hint"
                />
                <p id="nurse-discharge-notes-hint" className="text-sm text-muted-foreground">
                  Left empty, this is sent as "Physical discharge safety checklist completed.
                  Patient discharged home in stable condition."
                </p>
              </div>
            </>
          ) : (
            <ReasonField
              id="nurse-deterioration-reason"
              label="Deterioration findings and urgent clinical rationale"
              value={deteriorationReason}
              onValueChange={setDeteriorationReason}
              example="Patient developed acute dizziness, diaphoresis, and BP dropped to 85/50 upon standing. Rapid response called; discharge cancelled."
            />
          )}
        </div>

        {!showDeteriorationForm ? (
          <DialogFooter className="sm:flex-wrap sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              className="border-destructive-border text-destructive"
              onClick={() => setShowDeteriorationForm(true)}
              disabled={isLoading}
            >
              Clinical deterioration (return to doctor)
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
              {gatesLeft > 0 && (
                <p className="text-sm text-muted-foreground sm:mr-2">{gatesLeft} of 6 left</p>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => setFinalizeOpen(true)}
                loading={isLoading}
                disabled={!allGatesPassed}
              >
                Complete discharge
              </Button>
            </div>
          </DialogFooter>
        ) : (
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDeteriorationForm(false)}
              disabled={isLoading}
            >
              Back to checklist
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDeteriorationRollback}
              loading={isLoading}
              disabled={deteriorationReason.trim().length < 5}
            >
              Abort discharge and return to doctor
            </Button>
          </DialogFooter>
        )}
        <ConfirmDestructiveAction
          open={finalizeOpen}
          onOpenChange={setFinalizeOpen}
          title="Complete the physical discharge?"
          description={
            <p>
              {patient ? `${patient.first_name} ${patient.last_name}` : 'The patient'} will be
              marked as discharged and the bed released for cleaning. This cannot be undone from
              this screen.
            </p>
          }
          confirmLabel="Complete physical discharge"
          reasonLabel="Discharge confirmation (recorded in the audit log)"
          reasonPlaceholder="Patient collected by daughter, transport confirmed, belongings checked."
          isPending={isLoading}
          onConfirm={handleConfirmApprove}
        />
      </DialogContent>
    </Dialog>
  );
}
