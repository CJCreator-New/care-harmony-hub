import { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { CheckCircle2, OctagonAlert, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { PrescriptionNotes } from '@/components/pharmacy/PrescriptionNotes';
import { PrescriptionItemLines } from '@/components/pharmacy/PrescriptionSummary';
import { OrderSafetyPanel } from '@/components/prescriptions/OrderSafetyPanel';
import {
  buildPrescriptionSafetyColumns,
  overrideSummary,
  priorOverridesForFindings,
  toOrderItems,
  useOrderSafety,
  usePatientClinicalContext,
  type PatientClinicalContext,
  type PrescriptionSafetyColumns,
} from '@/modules/order-safety';
import type { Prescription } from '@/lib/hooks/pharmacy';

export interface PrescriptionApprovalModalProps {
  prescription: Prescription;
  onClose: () => void;
  /** Saves the approval. It rejects when nothing was saved, and the dialog shows why. */
  onApprove: (data: {
    notes?: string;
    /** Pharmacist safety verification to append to the prescription's safety record. */
    safety: PrescriptionSafetyColumns;
  }) => Promise<unknown>;
}

const isUnreadableName = (name: unknown) =>
  typeof name !== 'string' ||
  !name.trim() ||
  name.startsWith('__ENCRYPTED__') ||
  name === '[Encrypted]';

/**
 * Pharmacist verification (ADR-0004) with the fail-closed order-safety engine.
 * Allergies and current medications are loaded from the patient record (the
 * previous version read `prescription.patient.allergies`, which the queue query
 * never selected, so allergy checks always ran against an empty list).
 */
export function PrescriptionApprovalModal({
  prescription,
  onClose,
  onApprove,
}: PrescriptionApprovalModalProps) {
  const [generalNotes, setGeneralNotes] = useState('');
  const [isSigning, setIsSigning] = useState(false);
  const [problem, setProblem] = useState<string>();

  const safetyContext = usePatientClinicalContext({
    patientId: prescription.patient_id,
    excludePrescriptionId: prescription.id,
  });

  const rawItems = prescription.items;
  const unreadableCount = rawItems.filter((i) => isUnreadableName(i.medication_name)).length;

  // Medication names that could not be decrypted cannot be screened: fail closed.
  const patient: PatientClinicalContext | null = useMemo(() => {
    const ctx = safetyContext.context;
    if (!ctx) return null;
    if (unreadableCount === 0) return ctx;
    return {
      ...ctx,
      dataGaps: [
        ...(ctx.dataGaps || []),
        `${unreadableCount} medication name(s) on this prescription could not be decrypted`,
      ],
    };
  }, [safetyContext.context, unreadableCount]);

  const items = useMemo(
    () =>
      toOrderItems(
        rawItems.filter((i) => !isUnreadableName(i.medication_name)),
        'item'
      ),
    [rawItems]
  );
  // Unreadable-only prescriptions still need the incomplete-screening finding.
  const evaluatedItems = useMemo(
    () =>
      items.length > 0 || unreadableCount === 0
        ? items
        : [
            {
              clientItemId: 'unreadable',
              drugName: 'Unreadable medication',
              doseMg: Number.NaN,
              route: 'UNSPECIFIED' as const,
              frequency: 'unspecified',
            },
          ],
    [items, unreadableCount]
  );

  const safety = useOrderSafety({
    patient,
    items: evaluatedItems,
    actingRole: 'pharmacist',
    enabled: true,
    isContextLoading: safetyContext.isLoading,
    contextError: safetyContext.loadError,
  });

  const priorOverrides = useMemo(
    () =>
      priorOverridesForFindings(
        [...(prescription.allergy_alerts ?? []), ...(prescription.drug_interactions ?? [])],
        safety.findings
      ),
    [prescription.allergy_alerts, prescription.drug_interactions, safety.findings]
  );
  const withoutPrescriberOverride = safety.findings.filter(
    (f) => f.requiresPhysicianOverride && !f.isHardStop && !priorOverrides[f.code]
  ).length;

  const allergyList = safetyContext.context?.allergies ?? [];
  const allergyUnknown = safetyContext.context?.allergyStatusUnknown;

  const handleSubmit = async () => {
    if (!safety.canProceed || isSigning) return;
    setIsSigning(true);
    setProblem(undefined);
    try {
      const receipt = await safety.clearAndSign('PHARMACIST_DISPENSE');
      const notes = [
        generalNotes.trim() || undefined,
        overrideSummary(safety.findings, receipt.overridesApplied).replace(
          /\[CLINICAL SAFETY OVERRIDE\]/g,
          '[PHARMACIST VERIFICATION]'
        ) || undefined,
      ]
        .filter(Boolean)
        .join('\n');
      await onApprove({
        notes: notes || undefined,
        safety: buildPrescriptionSafetyColumns(safety.findings, receipt),
      });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setIsSigning(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isSigning && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pharmacist Clinical Verification & DUR Review</DialogTitle>
          <DialogDescription>
            Read the allergies, interactions and doses. Nothing can be dispensed before you approve
            it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 text-sm">
          <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-muted p-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Patient</dt>
              <dd className="font-semibold">
                {prescription.patient?.first_name} {prescription.patient?.last_name}
              </dd>
              <dd className="identifier">{prescription.patient?.mrn || 'MRN not recorded'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Documented allergies</dt>
              <dd className="mt-0.5 flex flex-wrap gap-1">
                {safetyContext.isLoading ? (
                  <span className="text-muted-foreground">Loading…</span>
                ) : !safetyContext.context ? (
                  <span className="font-semibold text-destructive">Unavailable</span>
                ) : allergyList.length > 0 ? (
                  allergyList.map((allergy: string) => (
                    <Badge key={allergy} variant="destructive">
                      <TriangleAlert aria-hidden="true" />
                      {allergy}
                    </Badge>
                  ))
                ) : allergyUnknown ? (
                  <span className="font-semibold text-warning">Not recorded</span>
                ) : (
                  'No allergies recorded'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Prescriber</dt>
              <dd>
                Dr. {prescription.prescriber?.first_name} {prescription.prescriber?.last_name}
              </dd>
            </div>
          </dl>

          <PrescriptionNotes notes={prescription.notes} />

          <section aria-labelledby="approval-items">
            <h3 id="approval-items" className="mb-2 text-sm font-semibold">
              Medicines ({rawItems.length})
            </h3>
            <PrescriptionItemLines
              items={rawItems.map((item) => ({
                ...item,
                frequency: [item.frequency, item.duration].filter(Boolean).join(', '),
              }))}
            />
          </section>

          <section aria-labelledby="approval-safety" className="space-y-3 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="approval-safety" className="text-sm font-semibold">
                Safety checks
              </h3>
              {safety.status === 'checking' ? (
                <Badge variant="outline">Checking…</Badge>
              ) : safety.status === 'error' || safety.hasHardStop ? (
                <Badge variant="destructive">
                  <OctagonAlert aria-hidden="true" />
                  Blocked
                </Badge>
              ) : safety.findings.some((f) => f.requiresPhysicianOverride) ? (
                <Badge variant="warning">
                  <TriangleAlert aria-hidden="true" />
                  Verification required
                </Badge>
              ) : (
                <Badge variant="outline">
                  <CheckCircle2 aria-hidden="true" />
                  No blocking findings
                </Badge>
              )}
            </div>

            {withoutPrescriberOverride > 0 && (
              <p className="font-medium text-warning">
                {withoutPrescriberOverride} finding(s) have no prescriber override on record.
                Contact the prescriber before verifying, and record the outcome in the note.
              </p>
            )}

            <OrderSafetyPanel
              safety={safety}
              priorOverrides={priorOverrides}
              overrideLabel="Pharmacist verification note"
            />
          </section>

          <div className="space-y-2">
            <Label htmlFor="pharmacist-general-notes">Note (optional)</Label>
            <Textarea
              id="pharmacist-general-notes"
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
            />
          </div>

          {problem && (
            <Alert variant="destructive">
              <OctagonAlert aria-hidden="true" />
              <AlertTitle>Not approved</AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isSigning}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!safety.canProceed} loading={isSigning}>
            Approve & Release to Dispense
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
