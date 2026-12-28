import { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ChevronDown } from 'lucide-react';
import { ICD10Autocomplete } from './ICD10Autocomplete';
import { CPTCodeMapper } from './CPTCodeMapper';
import { StepSection } from './steps/StepSection';
import { ICD10Code, StructuredDiagnosis } from '@/types/icd10';
import { useUpdateConsultation } from '@/hooks/useConsultations';
import { useCreatePrescription } from '@/lib/hooks/pharmacy';
import { OrderSafetyPanel } from '@/components/prescriptions/OrderSafetyPanel';
import {
  buildPrescriptionSafetyColumns,
  overrideSummary,
  toOrderItems,
  useOrderSafety,
  usePatientClinicalContext,
  type SafetyClearanceReceipt,
} from '@/modules/order-safety';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { useClinicalMetrics } from '@/hooks/useClinicalMetrics';
import { mapToCanonicalLabPriority, mapToWorkflowPriority } from '@/utils/labPriority';
import { toast } from 'sonner';
import { VoiceDocumentation } from '../doctor/VoiceDocumentation';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

interface QuickConsultationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  consultation: any;
}

const RX_FIELDS = [
  { key: 'medication', label: 'Medication' },
  { key: 'dosage', label: 'Dosage' },
  { key: 'frequency', label: 'Frequency' },
] as const;

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message;
  }
  return 'Unknown error';
};

export function QuickConsultationModal({
  open,
  onOpenChange,
  consultation,
}: QuickConsultationModalProps) {
  const [diagnosis, setDiagnosis] = useState<StructuredDiagnosis | null>(null);
  const [cptCodes, setCptCodes] = useState<string[]>([]);
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [labOrders, setLabOrders] = useState<any[]>([]);
  const [notes, setNotes] = useState('');
  const [notifyPharmacy, setNotifyPharmacy] = useState(false);
  const [notifyLab, setNotifyLab] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [newRx, setNewRx] = useState({ medication: '', dosage: '', frequency: '' });
  const [newLabOrder, setNewLabOrder] = useState({ test: '', priority: 'routine' });

  const updateConsultation = useUpdateConsultation();
  const createPrescription = useCreatePrescription();
  const createLabOrder = useCreateLabOrder();

  // Fail-closed order safety for the quick-consultation prescriptions (S0-07).
  const safetyContext = usePatientClinicalContext({
    patientId: consultation?.patient_id,
    enabled: open && !!consultation?.patient_id,
  });
  const rxOrderItems = useMemo(() => toOrderItems(prescriptions, 'quick'), [prescriptions]);
  const orderSafety = useOrderSafety({
    patient: safetyContext.context,
    items: rxOrderItems,
    actingRole: 'doctor',
    enabled: open,
    isContextLoading: safetyContext.isLoading,
    contextError: safetyContext.loadError,
  });
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { recordOperation, recordCustomEvent, recordError } = useClinicalMetrics();

  const triggerWorkflowSafely = async (
    event: Parameters<typeof triggerWorkflow>[0],
    context: string
  ) => {
    try {
      await triggerWorkflow(event);
    } catch (error) {
      console.error(
        `Workflow side effect failed during ${context}:`,
        getErrorMessage(error),
        error
      );
    }
  };

  const handleAddDiagnosis = (code: ICD10Code) => {
    setDiagnosis({
      id: crypto.randomUUID(),
      icd_code: code.code,
      description: code.short_description,
      type: 'primary',
      added_at: new Date().toISOString(),
    });
  };

  const handleAddRx = () => {
    if (!newRx.medication) return;
    setPrescriptions((prev) => [...prev, { ...newRx }]);
    setNewRx({ medication: '', dosage: '', frequency: '' });
  };

  const handleAddLabOrder = () => {
    if (!newLabOrder.test) return;
    setLabOrders((prev) => [...prev, { ...newLabOrder }]);
    setNewLabOrder({ test: '', priority: 'routine' });
  };

  const getUnsentOrderMessage = (): string | null => {
    if (newRx.medication.trim()) {
      return `"${newRx.medication.trim()}" was typed but not added. Click "+ Add Prescription" or clear it before completing.`;
    }
    if (newLabOrder.test.trim()) {
      return `"${newLabOrder.test.trim()}" was typed but not added. Click "+ Add Lab Order" or clear it before completing.`;
    }
    if (prescriptions.length > 0 && !notifyPharmacy) {
      return `${prescriptions.length} prescription(s) entered but "Send to Pharmacy" is not ticked. Tick "Send to Pharmacy" to issue them, or remove them before completing.`;
    }
    if (labOrders.length > 0 && !notifyLab) {
      return `${labOrders.length} lab order(s) entered but "Send to Lab" is not ticked. Tick "Send to Lab" to order them, or remove them before completing.`;
    }
    return null;
  };

  const handleComplete = async () => {
    if (!diagnosis) {
      toast.error('Add a diagnosis');
      return;
    }

    // A clinical order the doctor entered is never silently discarded. In this
    // system a saved prescription IS a pharmacy order (useCreatePrescription
    // queues it for pharmacist review, ADR-0004) and there is no "not routed"
    // status, so "Send to Pharmacy" cannot be optional for entered prescriptions.
    // Same for lab orders and "Send to Lab". Block instead of dropping them.
    const unsentOrderMessage = getUnsentOrderMessage();
    if (unsentOrderMessage) {
      toast.error(unsentOrderMessage);
      return;
    }

    const willCreatePrescriptions = prescriptions.length > 0;
    let safetyReceipt: SafetyClearanceReceipt | null = null;
    if (willCreatePrescriptions) {
      if (!orderSafety.canProceed) {
        toast.error(
          orderSafety.errorMessage
            ? `Cannot complete: ${orderSafety.errorMessage}`
            : orderSafety.hardStops.length > 0
              ? `Cannot complete: ${orderSafety.hardStops[0].title}. Change the prescription.`
              : orderSafety.unhandledOverrides.length > 0
                ? `Cannot complete: document a clinical override for ${orderSafety.unhandledOverrides.length} medication safety finding(s).`
                : 'Medication safety checks are still running. Try again in a moment.'
        );
        return;
      }
      try {
        safetyReceipt = await orderSafety.clearAndSign('DOCTOR_PRESCRIBE');
      } catch (error) {
        toast.error(`Prescription safety clearance failed: ${getErrorMessage(error)}`);
        return;
      }
    }

    setIsCompleting(true);
    try {
      // Update consultation with minimal data
      await updateConsultation.mutateAsync({
        id: consultation.id,
        clinical_notes: notes,
        status: 'completed',
        completed_at: new Date().toISOString(),
      } as any);

      const patientName = `${consultation.patient?.first_name} ${consultation.patient?.last_name}`;

      // Handle prescriptions
      if (willCreatePrescriptions) {
        // Phase 3B: Record prescription creation with telemetry
        const prescriptionResult = await recordOperation(
          {
            operationName: 'create_prescription_batch',
            workflowType: 'prescription',
            attributes: {
              'consultation.id': consultation.id,
              'patient.id': consultation.patient_id,
              'prescription.count': prescriptions.length,
              items_total: prescriptions.reduce((sum: number, rx: any) => sum + 1, 0),
            },
          },
          async () => {
            return await createPrescription.mutateAsync({
              patientId: consultation.patient_id,
              consultationId: consultation.id,
              items: prescriptions.map((rx: any) => ({
                medication_name: rx.medication,
                dosage: rx.dosage,
                frequency: rx.frequency,
                duration: rx.duration,
                instructions: rx.instructions,
              })),
              notes: [
                notes,
                overrideSummary(orderSafety.findings, safetyReceipt?.overridesApplied ?? []),
              ]
                .filter(Boolean)
                .join('\n'),
              safety: buildPrescriptionSafetyColumns(orderSafety.findings, safetyReceipt),
            });
          }
        );

        recordCustomEvent('prescription_batch.created', {
          prescription_id: prescriptionResult.id,
          patient_id: consultation.patient_id,
          item_count: prescriptions.length,
          has_notes: !!notes,
        });

        await triggerWorkflowSafely(
          {
            type: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CREATED,
            patientId: consultation.patient_id,
            data: {
              patientName,
              prescriptionId: prescriptionResult.id,
              medicationCount: prescriptions.length,
            },
          },
          'quick prescription creation'
        );
      }

      // Handle lab orders (unsent lab orders were blocked above)
      if (labOrders.length > 0) {
        for (const order of labOrders) {
          // Use createLabOrder so the durable lab_queue entry is also created
          const labOrder = await createLabOrder.mutateAsync({
            hospital_id: consultation.hospital_id,
            patient_id: consultation.patient_id,
            consultation_id: consultation.id,
            ordered_by: consultation.doctor_id,
            test_name: order.test,
            priority: mapToCanonicalLabPriority(order.priority) as any,
            status: 'pending',
          } as any);

          await triggerWorkflowSafely(
            {
              type: WORKFLOW_EVENT_TYPES.LAB_ORDER_CREATED,
              patientId: consultation.patient_id,
              priority: mapToWorkflowPriority(order.priority),
              data: {
                patientName,
                testName: order.test,
                labOrderId: labOrder.id,
                priority: mapToCanonicalLabPriority(order.priority),
              },
            },
            'quick lab order creation'
          );
        }
      }

      await triggerWorkflowSafely(
        {
          type: WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED,
          patientId: consultation.patient_id,
          data: {
            patientName,
            consultationId: consultation.id,
            diagnosisCode: diagnosis.icd_code,
            prescriptionCount: prescriptions.length,
            labOrderCount: labOrders.length,
          },
        },
        'quick consultation completion'
      );

      toast.success('Consultation completed');
      onOpenChange(false);
    } catch (error) {
      const message = getErrorMessage(error);
      console.error('Failed to complete quick consultation:', message, error);
      toast.error(`Failed to complete consultation: ${message}`);
    } finally {
      setIsCompleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Quick Consultation - {consultation?.patient?.first_name}{' '}
            {consultation?.patient?.last_name}
          </DialogTitle>
          <DialogDescription>
            Capture a diagnosis, add prescriptions or lab orders, and complete the consultation in a
            condensed workflow.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <StepSection title="Primary Diagnosis">
            {diagnosis ? (
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">{diagnosis.description}</p>
                  <p className="identifier text-muted-foreground">{diagnosis.icd_code}</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setDiagnosis(null)}>
                  Change
                </Button>
              </div>
            ) : (
              <ICD10Autocomplete
                onSelect={handleAddDiagnosis}
                placeholder="Search for primary diagnosis..."
              />
            )}
          </StepSection>

          {diagnosis && (
            <CPTCodeMapper
              selectedCodes={cptCodes}
              onChange={setCptCodes}
              diagnosisCode={diagnosis.icd_code}
            />
          )}

          <StepSection title="Prescriptions">
            {prescriptions.length > 0 && <OrderSafetyPanel safety={orderSafety} />}
            {prescriptions.length > 0 && (
              <ul aria-label="Prescriptions added" className="divide-y border-y text-sm">
                {prescriptions.map((rx: any, i: number) => (
                  <li
                    key={`${rx.medication}-${i}`}
                    className="flex items-center justify-between gap-4 py-2"
                  >
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{rx.medication}</span>{' '}
                      {[rx.dosage, rx.frequency].filter(Boolean).join(', ')}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      title={`Remove ${rx.medication}`}
                      onClick={() => setPrescriptions((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      ×
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              {RX_FIELDS.map(({ key, label }) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`quick-rx-${key}`}>{label}</Label>
                  <Input
                    id={`quick-rx-${key}`}
                    value={newRx[key]}
                    onChange={(e) => setNewRx((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={label}
                    autoComplete="off"
                  />
                </div>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={handleAddRx} disabled={!newRx.medication}>
              + Add Prescription
            </Button>
            {prescriptions.length > 0 && !notifyPharmacy && (
              <p role="alert" className="text-sm font-medium text-warning">
                Tick &quot;Send to Pharmacy&quot; to issue these prescriptions, or remove them. The
                consultation cannot be completed with unsent prescriptions.
              </p>
            )}
            <div className="flex items-center gap-3">
              <Checkbox
                id="notify-pharmacy"
                checked={notifyPharmacy}
                onCheckedChange={(checked) => setNotifyPharmacy(checked === true)}
              />
              <Label htmlFor="notify-pharmacy">Send to Pharmacy</Label>
            </div>
          </StepSection>

          <StepSection title="Lab Orders">
            {labOrders.length > 0 && (
              <ul aria-label="Lab orders added" className="divide-y border-y text-sm">
                {labOrders.map((order: any, i: number) => (
                  <li
                    key={`${order.test}-${i}`}
                    className="flex items-center justify-between gap-4 py-2"
                  >
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{order.test}</span> ({order.priority})
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      title={`Remove ${order.test}`}
                      onClick={() => setLabOrders((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      ×
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="space-y-1.5">
                <Label htmlFor="quick-lab-test">Test</Label>
                <Input
                  id="quick-lab-test"
                  value={newLabOrder.test}
                  onChange={(e) => setNewLabOrder((prev) => ({ ...prev, test: e.target.value }))}
                  placeholder="Test name"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-lab-priority">Priority</Label>
                <Select
                  value={newLabOrder.priority}
                  onValueChange={(v) => setNewLabOrder((prev) => ({ ...prev, priority: v }))}
                >
                  <SelectTrigger id="quick-lab-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="routine">Routine</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="stat">STAT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleAddLabOrder}
              disabled={!newLabOrder.test}
            >
              + Add Lab Order
            </Button>
            {labOrders.length > 0 && !notifyLab && (
              <p role="alert" className="text-sm font-medium text-warning">
                Tick &quot;Send to Lab&quot; to order these tests, or remove them. The consultation
                cannot be completed with unsent lab orders.
              </p>
            )}
            <div className="flex items-center gap-3">
              <Checkbox
                id="notify-lab"
                checked={notifyLab}
                onCheckedChange={(checked) => setNotifyLab(checked === true)}
              />
              <Label htmlFor="notify-lab">Send to Lab</Label>
            </div>
          </StepSection>

          <StepSection title="Clinical Documentation">
            <div className="space-y-1.5">
              <Label htmlFor="quick-notes">Clinical notes</Label>
              <Textarea
                id="quick-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="min-h-24"
              />
            </div>
            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm">
                  Dictate notes
                  <ChevronDown aria-hidden="true" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4">
                <VoiceDocumentation
                  onSave={(voiceNote) =>
                    setNotes((prev) => prev + (prev ? '\n\n' : '') + voiceNote)
                  }
                />
              </CollapsibleContent>
            </Collapsible>
          </StepSection>

          <DialogFooter className="border-t pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleComplete} disabled={!diagnosis} loading={isCompleting}>
              Complete Consultation
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
