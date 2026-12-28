import { useState, useEffect, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { OctagonAlert } from 'lucide-react';
import { DoseSummary } from './DoseSummary';
import {
  isHighAlertMedication,
  getPreconditionsForMedication,
  areFiveRightsSatisfied,
  FiveRightsChecklist,
} from '@/lib/clinical/medicationAdministrationRules';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export interface MedicationAdministrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: any;
  patient: any;
  onAdminister: (data: {
    prescriptionId: string;
    patientId: string;
    medicationName: string;
    dosage: string;
    route: string;
    site?: string;
    preconditionValue?: number;
    witnessId?: string;
    witnessName?: string;
    notes?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function MedicationAdministrationModal({
  open,
  onOpenChange,
  prescription,
  patient,
  onAdminister,
  isLoading = false,
}: MedicationAdministrationModalProps) {
  // 5 Rights
  const [fiveRights, setFiveRights] = useState<FiveRightsChecklist>({
    rightPatient: true,
    rightDrug: false,
    rightDose: false,
    rightRoute: false,
    rightTime: false,
  });

  // Precondition checks
  const [preconditionInput, setPreconditionInput] = useState('');
  const [preconditionOverridden, setPreconditionOverridden] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  // Dual witness for high alert
  const [witnessName, setWitnessName] = useState('');
  const [witnessConfirmed, setWitnessConfirmed] = useState(false);

  // Administration Details
  const [selectedRoute, setSelectedRoute] = useState('Oral');
  const [selectedSite, setSelectedSite] = useState('');
  const [notes, setNotes] = useState('');

  const medName = prescription?.medication_name || '';
  const isHighAlert = useMemo(() => isHighAlertMedication(medName), [medName]);
  const preconditionRule = useMemo(() => getPreconditionsForMedication(medName), [medName]);

  // Route defaults
  useEffect(() => {
    if (prescription && open) {
      setFiveRights({
        rightPatient: true,
        rightDrug: false,
        rightDose: false,
        rightRoute: false,
        rightTime: false,
      });
      setPreconditionInput('');
      setPreconditionOverridden(false);
      setOverrideReason('');
      setWitnessName('');
      setWitnessConfirmed(false);
      setNotes('');

      const dosageStr = (prescription.dosage || '').toLowerCase();
      if (dosageStr.includes('iv') || dosageStr.includes('infusion')) {
        setSelectedRoute('Intravenous (IV Push)');
        setSelectedSite('Peripheral IV Line');
      } else if (dosageStr.includes('subq') || dosageStr.includes('subcutaneous')) {
        setSelectedRoute('Subcutaneous (SubQ)');
        setSelectedSite('Right Abdomen SubQ');
      } else if (dosageStr.includes('im') || dosageStr.includes('intramuscular')) {
        setSelectedRoute('Intramuscular (IM)');
        setSelectedSite('Right Deltoid');
      } else {
        setSelectedRoute('Oral');
        setSelectedSite('');
      }
    }
  }, [prescription, open]);

  if (!prescription || !patient) return null;

  // Evaluate Precondition
  const numericPrecondition = parseFloat(preconditionInput);
  const isPreconditionBreached =
    preconditionRule &&
    Number.isFinite(numericPrecondition) &&
    preconditionRule.minAllowed !== undefined &&
    numericPrecondition < preconditionRule.minAllowed;

  const isPreconditionMissing =
    preconditionRule && (!preconditionInput || isNaN(numericPrecondition));

  const allFiveRightsSatisfied = areFiveRightsSatisfied(fiveRights);

  const canSubmit =
    allFiveRightsSatisfied &&
    (!isHighAlert || (witnessConfirmed && witnessName.trim().length >= 3)) &&
    (!preconditionRule ||
      (!isPreconditionMissing &&
        (!isPreconditionBreached ||
          (preconditionOverridden && overrideReason.trim().length >= 5))));

  const handleToggleRight = (key: keyof FiveRightsChecklist) => {
    setFiveRights((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      toast.error(
        'Complete all 5 Rights, clinical vital checks, and high-alert witness requirements.'
      );
      return;
    }

    await onAdminister({
      prescriptionId: prescription.id,
      patientId: patient.id,
      medicationName: prescription.medication_name,
      dosage: prescription.dosage,
      route: selectedRoute,
      site: selectedSite.trim() || undefined,
      preconditionValue: Number.isFinite(numericPrecondition) ? numericPrecondition : undefined,
      witnessName: isHighAlert ? witnessName.trim() : undefined,
      notes: notes.trim() || undefined,
    });
  };

  const rights: { key: keyof FiveRightsChecklist; name: string; detail: string }[] = [
    {
      key: 'rightPatient',
      name: 'Right Patient',
      detail: `${patient.first_name} ${patient.last_name}`,
    },
    { key: 'rightDrug', name: 'Right Drug', detail: prescription.medication_name },
    { key: 'rightDose', name: 'Right Dose', detail: prescription.dosage },
    { key: 'rightRoute', name: 'Right Route', detail: selectedRoute },
    {
      key: 'rightTime',
      name: 'Right Time',
      detail: 'Within scheduled administration window (+/- 60 min)',
    },
  ];
  // Mirrors `canSubmit`, so a disabled button always says what it is waiting for.
  const rightsLeft = rights.filter(({ key }) => !fiveRights[key]).length;
  const stillNeeded = [
    isHighAlert && witnessName.trim().length < 3 && 'the witness name',
    isHighAlert && !witnessConfirmed && 'the witness confirmation',
    preconditionRule && isPreconditionMissing && preconditionRule.parameterName,
    isPreconditionBreached &&
      !(preconditionOverridden && overrideReason.trim().length >= 5) &&
      'the override and its rationale',
    rightsLeft > 0 && `${rightsLeft} of the 5 Rights`,
  ].filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Give medication</DialogTitle>
          <DialogDescription>
            Verify the 5 Rights of Medication Administration, review pre-condition vitals, and sign.
          </DialogDescription>
        </DialogHeader>

        <DoseSummary
          patient={patient}
          medicationName={prescription.medication_name}
          dosage={prescription.dosage}
          frequency={prescription.frequency}
          badge={isHighAlert && <Badge variant="emergency">ISMP High Alert</Badge>}
        >
          {prescription.instructions && (
            <p className="break-words text-sm">{prescription.instructions}</p>
          )}
        </DoseSummary>

        {isHighAlert && (
          <section
            aria-labelledby="witness-title"
            className="space-y-4 rounded-xl border-2 border-destructive bg-destructive-subtle p-4"
          >
            <div className="flex items-start gap-3">
              <OctagonAlert
                className="mt-0.5 size-5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h3 id="witness-title" className="text-sm font-semibold text-destructive">
                  Mandatory Dual-Nurse Independent Witness Verification
                </h3>
                <p className="text-sm">
                  High-alert medication protocol requires a secondary licensed nurse to
                  independently verify the patient, vial/bag label, dosage calculation, and pump
                  settings.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="witness-name">Witnessing nurse name or staff ID *</Label>
              <Input
                id="witness-name"
                value={witnessName}
                onChange={(e) => setWitnessName(e.target.value)}
                autoComplete="off"
                aria-required="true"
              />
            </div>
            <label
              htmlFor="witness-confirm"
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
            >
              <Checkbox
                id="witness-confirm"
                checked={witnessConfirmed}
                onCheckedChange={(c) => setWitnessConfirmed(Boolean(c))}
              />
              Witness verifies 5 Rights & syringe/pump calibration
            </label>
          </section>
        )}

        {preconditionRule && (
          <section aria-labelledby="precondition-title" className="space-y-3">
            <h3 id="precondition-title" className="text-base font-semibold">
              Required clinical pre-condition
            </h3>
            <div className="space-y-2">
              <Label htmlFor="precondition-value">{preconditionRule.parameterName} *</Label>
              <div className="relative max-w-60">
                <Input
                  id="precondition-value"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={preconditionInput}
                  onChange={(e) => setPreconditionInput(e.target.value)}
                  aria-required="true"
                  aria-describedby="precondition-note"
                  className={cn(
                    'h-12 pr-16 text-lg font-medium tabular-nums [appearance:textfield] touch:h-12 [&::-webkit-inner-spin-button]:appearance-none',
                    isPreconditionBreached && 'border-destructive bg-destructive-subtle'
                  )}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
                >
                  {preconditionRule.unit}
                </span>
              </div>
              <p id="precondition-note" className="text-sm text-muted-foreground">
                Safe Minimum: &gt;= {preconditionRule.minAllowed} {preconditionRule.unit}
              </p>
            </div>

            {isPreconditionBreached && (
              <Alert variant="destructive">
                <OctagonAlert />
                <AlertDescription className="mb-0.5 font-semibold">
                  {preconditionRule.warningMessage}
                </AlertDescription>
                <AlertDescription className="space-y-3">
                  <label
                    htmlFor="override-precondition"
                    className="flex min-h-11 cursor-pointer items-center gap-3"
                  >
                    <Checkbox
                      id="override-precondition"
                      checked={preconditionOverridden}
                      onCheckedChange={(c) => setPreconditionOverridden(Boolean(c))}
                    />
                    Physician verbal override obtained to administer despite low parameter
                  </label>
                  {preconditionOverridden && (
                    <div className="space-y-2">
                      <Label htmlFor="override-reason">
                        Override rationale and ordering doctor's name *
                      </Label>
                      <Input
                        id="override-reason"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        aria-required="true"
                      />
                    </div>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="admin-route">Route *</Label>
            <Select value={selectedRoute} onValueChange={setSelectedRoute}>
              <SelectTrigger id="admin-route">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Oral">Oral (PO)</SelectItem>
                <SelectItem value="Intravenous (IV Push)">Intravenous (IV Push)</SelectItem>
                <SelectItem value="Intravenous (IV Piggyback)">
                  Intravenous (IV Piggyback)
                </SelectItem>
                <SelectItem value="Subcutaneous (SubQ)">Subcutaneous (SubQ)</SelectItem>
                <SelectItem value="Intramuscular (IM)">Intramuscular (IM)</SelectItem>
                <SelectItem value="Sublingual">Sublingual</SelectItem>
                <SelectItem value="Inhalation">Inhalation (Nebulizer / MDI)</SelectItem>
                <SelectItem value="Topical / Transdermal">Topical / Transdermal</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="admin-site">Site or line</Label>
            <Input
              id="admin-site"
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              aria-describedby="admin-site-hint"
            />
            <p id="admin-site-hint" className="text-xs text-muted-foreground">
              For example: left antecubital IV
            </p>
          </div>
        </div>

        <fieldset>
          <legend className="mb-2 text-base font-semibold">
            The 5 Rights of Medication Administration
          </legend>
          <div className="divide-y rounded-xl border">
            {rights.map(({ key, name, detail }, index) => (
              <label
                key={key}
                htmlFor={`right-${key}`}
                className="flex min-h-14 cursor-pointer items-center gap-4 px-4 py-2.5"
              >
                <Checkbox
                  id={`right-${key}`}
                  checked={fiveRights[key]}
                  onCheckedChange={() => handleToggleRight(key)}
                />
                <span className="min-w-0">
                  <span className="block text-sm text-muted-foreground">
                    {index + 1}. {name}
                  </span>
                  <span
                    className={cn(
                      'block break-words text-base font-medium',
                      key === 'rightDose' && 'identifier'
                    )}
                  >
                    {detail}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="admin-notes">Remarks or patient response</Label>
          <Textarea
            id="admin-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>

        {stillNeeded.length > 0 && (
          <p id="admin-still-needed" className="text-sm font-medium">
            Still needed: {stillNeeded.join(', ')}.
          </p>
        )}

        <DialogFooter>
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
            onClick={handleSubmit}
            loading={isLoading}
            disabled={!canSubmit}
            aria-describedby={stillNeeded.length > 0 ? 'admin-still-needed' : undefined}
          >
            Sign and administer dose
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
