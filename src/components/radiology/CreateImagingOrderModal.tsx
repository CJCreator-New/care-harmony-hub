/**
 * CreateImagingOrderModal.tsx
 * Diagnostic Imaging Order Entry Modal
 *
 * Implements:
 * - Modality routing (X-Ray, CT, MRI, Ultrasound, Mammography)
 * - Anatomical region and laterality specification
 * - Contrast protocol assignment
 * - Clinical indication with diagnostic suggestions
 */

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { usePatients } from '@/lib/hooks/patients';
import { useRadiologyOrders } from '@/hooks/useRadiologyOrders';
import {
  ImagingModality,
  ContrastProtocol,
  AnatomicalRegion,
  MODALITY_CONFIGS,
} from '@/lib/clinical/radiologyWorkflowRules';

interface CreateImagingOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preselectedPatientId?: string;
}

const COMMON_INDICATIONS = [
  'Rule out acute pulmonary infiltrate / consolidation',
  'Suspected acute intracranial hemorrhage / stroke protocol',
  'RLQ acute abdominal pain / rule out appendicitis',
  'Trauma workup / acute spinal injury',
  'Severe pleuritic chest pain / rule out pulmonary embolism',
  'Suspected bone fracture following fall',
];

export function CreateImagingOrderModal({
  open,
  onOpenChange,
  preselectedPatientId,
}: CreateImagingOrderModalProps) {
  const { data: patientsData, isLoading: patientsLoading, isError: patientsError } = usePatients();
  const patientsList = patientsData?.patients || [];
  const { createImagingOrder } = useRadiologyOrders();

  const [patientId, setPatientId] = useState<string>(preselectedPatientId || '');
  const [modality, setModality] = useState<ImagingModality>('xray');
  const [region, setRegion] = useState<AnatomicalRegion>('chest');
  const [laterality, setLaterality] = useState<string>('Axial / Bilateral');
  const [contrastProtocol, setContrastProtocol] = useState<ContrastProtocol>('none');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [clinicalIndication, setClinicalIndication] = useState<string>('');

  useEffect(() => {
    if (preselectedPatientId) {
      setPatientId(preselectedPatientId);
    }
  }, [preselectedPatientId]);

  const config = MODALITY_CONFIGS[modality];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!patientId) {
      toast.error('Choose a patient');
      return;
    }
    if (!clinicalIndication.trim()) {
      toast.error('Clinical indication / reason for study is required');
      return;
    }

    createImagingOrder.mutate(
      {
        patientId,
        modality,
        anatomicalRegion: region,
        laterality,
        contrastProtocol,
        clinicalIndication: clinicalIndication.trim(),
        priority,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          setClinicalIndication('');
          setContrastProtocol('none');
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Order imaging study</DialogTitle>
          <DialogDescription>The study goes to the radiology worklist.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field
            id="img-patient"
            label="Patient *"
            error={
              patientsError ? 'Patients could not be loaded. Close this and try again.' : undefined
            }
          >
            <Combobox
              id="img-patient"
              value={patientId}
              onValueChange={setPatientId}
              options={patientsList.map((p) => ({
                value: p.id,
                label: `${p.first_name} ${p.last_name}`,
                detail: p.mrn,
              }))}
              placeholder={patientsLoading ? 'Loading patients' : 'Choose a patient'}
              searchPlaceholder="Name or MRN"
              aria-required
              aria-busy={patientsLoading}
              aria-invalid={patientsError}
              aria-describedby={patientsError ? 'img-patient-error' : undefined}
            />
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Imaging modality *</legend>
            <RadioGroup
              value={modality}
              onValueChange={(value) => setModality(value as ImagingModality)}
              className="grid gap-2 sm:grid-cols-2"
            >
              {(Object.keys(MODALITY_CONFIGS) as ImagingModality[]).map((key) => {
                const mod = MODALITY_CONFIGS[key];
                return (
                  <label
                    key={key}
                    htmlFor={`img-modality-${key}`}
                    className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm hover:bg-accent has-[[data-state=checked]]:border-primary"
                  >
                    <RadioGroupItem id={`img-modality-${key}`} value={key} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="font-medium">{mod.name}</span>
                      {mod.isIonizing && (
                        <span className="block">
                          <Badge variant="warning">Ionizing</Badge>
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </RadioGroup>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="img-region" label="Anatomical region *">
              <Select value={region} onValueChange={(v) => setRegion(v as AnatomicalRegion)}>
                <SelectTrigger id="img-region">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="chest">Chest / Thorax</SelectItem>
                  <SelectItem value="abdomen_pelvis">Abdomen & Pelvis</SelectItem>
                  <SelectItem value="brain_head">Brain / Head</SelectItem>
                  <SelectItem value="spine_cervical">Cervical Spine</SelectItem>
                  <SelectItem value="spine_lumbar">Lumbar Spine</SelectItem>
                  <SelectItem value="extremity_upper">Upper Extremity</SelectItem>
                  <SelectItem value="extremity_lower">Lower Extremity</SelectItem>
                  <SelectItem value="neck">Neck Soft Tissues</SelectItem>
                  <SelectItem value="cardiac">Cardiac</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="img-laterality" label="Laterality">
              <Select value={laterality} onValueChange={setLaterality}>
                <SelectTrigger id="img-laterality">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Axial / Bilateral">Axial / Bilateral</SelectItem>
                  <SelectItem value="Left">Left</SelectItem>
                  <SelectItem value="Right">Right</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="img-contrast" label="Contrast protocol">
              <Select
                value={contrastProtocol}
                onValueChange={(v) => setContrastProtocol(v as ContrastProtocol)}
              >
                <SelectTrigger id="img-contrast">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Non-Contrast (Plain)</SelectItem>
                  <SelectItem value="iv_contrast">IV Contrast Only</SelectItem>
                  <SelectItem value="oral_contrast">Oral Contrast Only</SelectItem>
                  <SelectItem value="iv_oral">IV + Oral Contrast</SelectItem>
                  <SelectItem value="triple_phase">Triple-Phase / Angiogram</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="img-priority" label="Priority">
              <Select value={priority} onValueChange={(v) => setPriority(v as 'normal' | 'urgent')}>
                <SelectTrigger id="img-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Routine / Normal</SelectItem>
                  <SelectItem value="urgent">Urgent / Stat</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          {contrastProtocol !== 'none' && config.requiresRenalScreeningForContrast && (
            <Alert variant="info">
              <AlertDescription>
                Technician will verify recent renal function (eGFR/Creatinine) during pre-scan
                safety gate to prevent CIN.
              </AlertDescription>
            </Alert>
          )}

          <Field id="img-indication" label="Clinical indication / reason for study *">
            <Textarea
              id="img-indication"
              placeholder="e.g. 54yo M with sudden onset severe pleuritic chest pain and dyspnea, D-dimer elevated..."
              value={clinicalIndication}
              onChange={(e) => setClinicalIndication(e.target.value)}
              rows={3}
              required
            />
            <div role="group" aria-label="Indication templates" className="flex flex-wrap gap-2">
              {COMMON_INDICATIONS.slice(0, 3).map((template) => (
                <Button
                  key={template}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-9 whitespace-normal text-left"
                  onClick={() => setClinicalIndication(template)}
                >
                  {template}
                </Button>
              ))}
            </div>
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!patientId || !clinicalIndication.trim()}
              loading={createImagingOrder.isPending}
            >
              Send imaging order
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
