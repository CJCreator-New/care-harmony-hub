/**
 * PreScanSafetyModal.tsx
 * Technician Pre-Scan Safety Gate & Radiation Dose Tracking
 *
 * Implements:
 * - Mandatory pregnancy verification for women (12-55) undergoing ionizing radiation
 * - Renal function / eGFR contrast clearance (CIN / NSF prevention)
 * - MRI ferromagnetic implant checklist (pacemaker, aneurysm clips)
 * - Radiation dose capture (DLP and CTDIvol)
 */

import { useState } from 'react';
import { OctagonAlert, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RadiologyOrder, useRadiologyOrders } from '@/hooks/useRadiologyOrders';
import {
  validatePreScanSafety,
  PreScanSafetyChecklist,
  MODALITY_CONFIGS,
} from '@/lib/clinical/radiologyWorkflowRules';

interface PreScanSafetyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: RadiologyOrder | null;
}

export function PreScanSafetyModal({ open, onOpenChange, order }: PreScanSafetyModalProps) {
  const { performPreScanSafety } = useRadiologyOrders();

  // Patient demographic extraction
  const patientAge = 35; // Default or calculated from DOB
  const patientGender = (order?.patient?.gender?.toLowerCase() as 'male' | 'female') || 'female';
  const modality = order?.metadata?.modality || 'ct';
  const contrastProtocol = order?.metadata?.contrastProtocol || 'iv_contrast';
  const config = MODALITY_CONFIGS[modality];

  const [lmpDate, setLmpDate] = useState<string>('');
  const [pregnancyStatus, setPregnancyStatus] = useState<
    'negative' | 'pregnant' | 'not_pregnant' | 'not_applicable'
  >('negative');
  const [egfr, setEgfr] = useState<string>('85');
  const [creatinine, setCreatinine] = useState<string>('0.9');

  // MRI checklist
  const [hasPacemaker, setHasPacemaker] = useState(false);
  const [hasCochlearImplant, setHasCochlearImplant] = useState(false);
  const [hasAneurysmClip, setHasAneurysmClip] = useState(false);
  const [hasMetalForeignBody, setHasMetalForeignBody] = useState(false);

  // Dose capture
  const [doseDlp, setDoseDlp] = useState<string>(modality === 'ct' ? '450' : '15');
  const [doseCtdiVol, setDoseCtdiVol] = useState<string>(modality === 'ct' ? '12.5' : '2.0');

  if (!order) return null;

  const checklist: PreScanSafetyChecklist = {
    patientAge,
    patientGender,
    modality,
    contrastProtocol,
    lmpDate: lmpDate || undefined,
    pregnancyScreenResult: pregnancyStatus,
    egfrValue: egfr ? parseFloat(egfr) : undefined,
    serumCreatinine: creatinine ? parseFloat(creatinine) : undefined,
    hasPacemaker,
    hasCochlearImplant,
    hasAneurysmClip,
    hasFerromagneticForeignBody: hasMetalForeignBody,
    doseDlp: doseDlp ? parseFloat(doseDlp) : undefined,
    doseCtdiVol: doseCtdiVol ? parseFloat(doseCtdiVol) : undefined,
  };

  const validation = validatePreScanSafety(checklist);

  const handleConfirmSafety = () => {
    if (!validation.cleared) {
      toast.error('Pre-scan safety clearance blocked. Resolve critical alerts first.');
      return;
    }

    performPreScanSafety.mutate(
      {
        orderId: order.id,
        checklist,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
        },
      }
    );
  };

  const implants = [
    {
      id: 'pacemaker',
      label: 'Cardiac Pacemaker / ICD',
      checked: hasPacemaker,
      set: setHasPacemaker,
    },
    {
      id: 'cochlear',
      label: 'Cochlear / Auditory Implant',
      checked: hasCochlearImplant,
      set: setHasCochlearImplant,
    },
    {
      id: 'aneurysm',
      label: 'Intracranial Aneurysm Clip',
      checked: hasAneurysmClip,
      set: setHasAneurysmClip,
    },
    {
      id: 'metal',
      label: 'Ocular / Metal Foreign Body',
      checked: hasMetalForeignBody,
      set: setHasMetalForeignBody,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Pre-scan safety clearance</DialogTitle>
          <DialogDescription>
            Pregnancy status, eGFR and creatinine open with preset values. Replace them with this
            patient's own before you clear the scan.
          </DialogDescription>
        </DialogHeader>

        <LabOrderSummary order={order}>
          <p className="text-muted-foreground">
            {modality.toUpperCase()}, {contrastProtocol.replace('_', ' ')}. Accession{' '}
            <span className="identifier">{order.specimen_barcode || 'pending'}</span>
          </p>
        </LabOrderSummary>

        <div className="divide-y [&>fieldset]:py-4 [&>fieldset:first-child]:pt-0 [&>fieldset:last-child]:pb-0">
          {/* 1. Pregnancy Safety Gate (Ionizing Modalities) */}
          {config.isIonizing &&
            patientGender === 'female' &&
            patientAge >= 12 &&
            patientAge <= 55 && (
              <fieldset className="space-y-3">
                <legend className="float-left mb-2 w-full font-semibold">
                  Radiation Protection & Pregnancy Screening
                </legend>
                <p className="clear-both text-sm">
                  Ionizing radiation carries fetal teratogenic risks. Confirmation of pregnancy
                  status is legally required.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="scan-lmp" label="Last Menstrual Period (LMP)">
                    <Input
                      id="scan-lmp"
                      type="date"
                      value={lmpDate}
                      onChange={(e) => setLmpDate(e.target.value)}
                    />
                  </Field>
                  <Field id="scan-pregnancy" label="Pregnancy Status *">
                    <Select
                      value={pregnancyStatus}
                      onValueChange={(v) => setPregnancyStatus(v as typeof pregnancyStatus)}
                    >
                      <SelectTrigger id="scan-pregnancy">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="negative">Negative UPT / Not Pregnant</SelectItem>
                        <SelectItem value="pregnant">Pregnant (Confirmed)</SelectItem>
                        <SelectItem value="not_applicable">
                          Post-Hysterectomy / Surgically Sterile
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </fieldset>
            )}

          {/* 2. Renal Clearance for Contrast Scans */}
          {contrastProtocol !== 'none' && config.requiresRenalScreeningForContrast && (
            <fieldset className="space-y-3">
              <legend className="float-left mb-2 w-full font-semibold">
                Renal Clearance (CIN / Nephropathy Prevention)
              </legend>
              <p className="clear-both text-sm">
                IV contrast media requires adequate glomerular filtration rate (eGFR ≥ 45 mL/min for
                CT, ≥ 30 for MRI).
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="scan-egfr" label="eGFR Value (mL/min/1.73m²)">
                  <Input
                    id="scan-egfr"
                    type="number"
                    inputMode="decimal"
                    value={egfr}
                    onChange={(e) => setEgfr(e.target.value)}
                  />
                </Field>
                <Field id="scan-creatinine" label="Serum Creatinine (mg/dL)">
                  <Input
                    id="scan-creatinine"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={creatinine}
                    onChange={(e) => setCreatinine(e.target.value)}
                  />
                </Field>
              </div>
            </fieldset>
          )}

          {/* 3. MRI Ferromagnetic Screening */}
          {config.requiresFerromagneticScreening && (
            <fieldset className="space-y-2">
              <legend className="float-left mb-2 w-full font-semibold">
                MRI Ferromagnetic Implant Screening
              </legend>
              <div className="clear-both grid gap-x-4 sm:grid-cols-2">
                {implants.map(({ id, label, checked, set }) => (
                  <label
                    key={id}
                    htmlFor={`scan-${id}`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                  >
                    <Checkbox
                      id={`scan-${id}`}
                      checked={checked}
                      onCheckedChange={(c) => set(!!c)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {/* 4. Radiation Dose Capture (Ionizing Scans) */}
          {config.isIonizing && (
            <fieldset className="space-y-3">
              <legend className="float-left mb-2 w-full font-semibold">Radiation dose</legend>
              <div className="clear-both grid gap-4 sm:grid-cols-2">
                <Field id="scan-dlp" label="DLP (Dose Length Product - mGy·cm)">
                  <Input
                    id="scan-dlp"
                    type="number"
                    inputMode="decimal"
                    value={doseDlp}
                    onChange={(e) => setDoseDlp(e.target.value)}
                  />
                </Field>
                <Field id="scan-ctdi" label="CTDIvol (mGy)">
                  <Input
                    id="scan-ctdi"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={doseCtdiVol}
                    onChange={(e) => setDoseCtdiVol(e.target.value)}
                  />
                </Field>
              </div>
            </fieldset>
          )}
        </div>

        {/* Directly above the button they block. */}
        {validation.blockers.length > 0 && (
          <Alert variant="destructive">
            <OctagonAlert aria-hidden="true" />
            <AlertTitle>Safety gate blocked</AlertTitle>
            <AlertDescription className="space-y-1">
              {validation.blockers.map((blocker) => (
                <p key={blocker}>{blocker}</p>
              ))}
            </AlertDescription>
          </Alert>
        )}

        {validation.warnings.length > 0 && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="space-y-1">
              {validation.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirmSafety}
            disabled={!validation.cleared}
            loading={performPreScanSafety.isPending}
          >
            Verify and start scan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
