import { useState, useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CheckCircle2 } from 'lucide-react';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { OrderSafetyPanel } from '@/components/prescriptions/OrderSafetyPanel';
import {
  toOrderItems,
  useOrderSafety,
  type PatientClinicalContext,
  type UseOrderSafetyReturn,
} from '@/modules/order-safety';
import { StepHeading, StepSection } from './StepSection';

interface TreatmentPlanStepProps {
  data: Record<string, any>;
  onUpdate: (field: string, value: any) => void;
  patientId?: string;
  consultationId?: string;
  /** Order-safety evaluation of `data.prescriptions`, owned by the consultation page (it also gates completion). */
  orderSafety: UseOrderSafetyReturn;
  /** Patient context used for the draft-row preview. */
  patientContext: PatientClinicalContext | null;
}

interface Prescription {
  medication_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

interface LabOrder {
  test: string;
  priority: string;
  notes: string;
  isSubmitted?: boolean;
  labOrderId?: string;
}

interface Referral {
  specialty: string;
  reason: string;
  urgency: string;
}

const PRESCRIPTION_FIELDS = [
  { key: 'medication_name', label: 'Medication' },
  { key: 'dosage', label: 'Dosage' },
  { key: 'frequency', label: 'Frequency' },
  { key: 'duration', label: 'Duration' },
] as const;

export function TreatmentPlanStep({
  data,
  onUpdate,
  patientId,
  consultationId,
  orderSafety,
  patientContext,
}: TreatmentPlanStepProps) {
  const { profile } = useAuth();
  const createLabOrder = useCreateLabOrder();

  const [newPrescription, setNewPrescription] = useState<Prescription>({
    medication_name: '',
    dosage: '',
    frequency: '',
    duration: '',
    instructions: '',
  });
  const [newLabOrder, setNewLabOrder] = useState<Omit<LabOrder, 'isSubmitted' | 'labOrderId'>>({
    test: '',
    priority: 'routine',
    notes: '',
  });
  const [newReferral, setNewReferral] = useState<Referral>({
    specialty: '',
    reason: '',
    urgency: 'routine',
  });

  const prescriptions = data.prescriptions || [];
  const labOrders: LabOrder[] = data.lab_orders || [];
  const referrals = data.referrals || [];

  // Preview: evaluate the draft row together with the committed rows, so the
  // prescriber sees allergy/interaction problems before adding it.
  const draftName = newPrescription.medication_name.trim();
  const draftItems = useMemo(
    () =>
      draftName
        ? [...toOrderItems(prescriptions, 'rx'), ...toOrderItems([newPrescription], 'draft')]
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      draftName,
      newPrescription.dosage,
      newPrescription.frequency,
      newPrescription.instructions,
      prescriptions,
    ]
  );
  const draftSafety = useOrderSafety({
    patient: patientContext,
    items: draftItems,
    debounceMs: 400,
    enabled: !!draftName,
    actingRole: 'doctor',
  });
  const draftFindingFilter = (f: { clientItemId?: string; interactingSubject?: string }) =>
    f.clientItemId === 'draft-0' || (!!f.interactingSubject && f.interactingSubject === draftName);
  const draftHasIssues = draftSafety.findings.some(
    (f) => draftFindingFilter(f) && (f.requiresPhysicianOverride || f.isHardStop)
  );
  const hasSafetyIssues =
    !!orderSafety.errorMessage ||
    orderSafety.hardStops.length > 0 ||
    orderSafety.unhandledOverrides.length > 0;

  const addPrescription = () => {
    if (newPrescription.medication_name.trim()) {
      onUpdate('prescriptions', [...prescriptions, { ...newPrescription }]);
      setNewPrescription({
        medication_name: '',
        dosage: '',
        frequency: '',
        duration: '',
        instructions: '',
      });
    }
  };

  const removePrescription = (index: number) => {
    onUpdate(
      'prescriptions',
      prescriptions.filter((_: Prescription, i: number) => i !== index)
    );
  };

  const addLabOrder = () => {
    if (newLabOrder.test.trim()) {
      onUpdate('lab_orders', [...labOrders, { ...newLabOrder, isSubmitted: false }]);
      setNewLabOrder({ test: '', priority: 'routine', notes: '' });
    }
  };

  const removeLabOrder = (index: number) => {
    const order = labOrders[index];
    if (order.isSubmitted) {
      toast.error('Cannot remove a submitted lab order');
      return;
    }
    onUpdate(
      'lab_orders',
      labOrders.filter((_: LabOrder, i: number) => i !== index)
    );
  };

  const submitLabOrder = async (index: number) => {
    const order = labOrders[index];
    if (!patientId || !profile?.id) {
      toast.error('Missing patient or profile information');
      return;
    }

    try {
      const result = await createLabOrder.mutateAsync({
        hospital_id: profile.hospital_id!,
        patient_id: patientId,
        consultation_id: consultationId,
        test_name: order.test,
        ordered_by: profile.id,
        priority:
          order.priority === 'stat'
            ? 'emergency'
            : order.priority === 'urgent'
              ? 'urgent'
              : 'normal',
        status: 'pending',
      });

      // Update the local state to mark as submitted
      const updatedOrders = [...labOrders];
      updatedOrders[index] = { ...order, isSubmitted: true, labOrderId: result.id };
      onUpdate('lab_orders', updatedOrders);

      toast.success(`Lab order for "${order.test}" submitted to laboratory`);
    } catch (error) {
      // Error is handled by the mutation
    }
  };

  const submitAllLabOrders = async () => {
    const unsubmittedOrders = labOrders.filter((o) => !o.isSubmitted);
    if (unsubmittedOrders.length === 0) {
      toast.info('All lab orders have already been submitted');
      return;
    }

    for (let i = 0; i < labOrders.length; i++) {
      if (!labOrders[i].isSubmitted) {
        await submitLabOrder(i);
      }
    }
  };

  const addReferral = () => {
    if (newReferral.specialty.trim()) {
      onUpdate('referrals', [...referrals, { ...newReferral }]);
      setNewReferral({ specialty: '', reason: '', urgency: 'routine' });
    }
  };

  const removeReferral = (index: number) => {
    onUpdate(
      'referrals',
      referrals.filter((_: Referral, i: number) => i !== index)
    );
  };

  const unsubmittedCount = labOrders.filter((o) => !o.isSubmitted).length;

  return (
    <div className="space-y-6">
      <StepHeading
        title="Treatment Plan"
        description="Define prescriptions, lab orders, and referrals"
      />

      <div className="space-y-2">
        <Label htmlFor="treatment_plan">Treatment Plan Notes *</Label>
        <Textarea
          id="treatment_plan"
          placeholder="Describe the overall treatment plan..."
          className="min-h-24"
          aria-required="true"
          value={data.treatment_plan || ''}
          onChange={(e) => onUpdate('treatment_plan', e.target.value)}
        />
      </div>

      <StepSection
        title={
          <>
            Prescriptions
            {hasSafetyIssues && <Badge variant="emergency">Safety review required</Badge>}
          </>
        }
      >
        {/* Fail-closed order safety (order-safety module): findings + per-finding override */}
        <OrderSafetyPanel safety={orderSafety} />

        {prescriptions.length > 0 && (
          <ul aria-label="Prescriptions added" className="divide-y border-y">
            {prescriptions.map((rx: Prescription, index: number) => (
              <li
                key={`${rx.medication_name}-${rx.dosage}-${rx.frequency}-${rx.duration}`}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{rx.medication_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {[rx.dosage, rx.frequency, rx.duration && `for ${rx.duration}`]
                      .filter(Boolean)
                      .join(', ') || 'No dosage, frequency or duration entered'}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => removePrescription(index)}
                >
                  Remove
                  <span className="sr-only"> {rx.medication_name}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div role="group" aria-label="New prescription" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PRESCRIPTION_FIELDS.map(({ key, label }) => (
              <div key={key} className="space-y-1.5">
                <Label htmlFor={`rx-${key}`}>{label}</Label>
                <Input
                  id={`rx-${key}`}
                  placeholder={label}
                  autoComplete="off"
                  value={newPrescription[key]}
                  onChange={(e) =>
                    setNewPrescription({ ...newPrescription, [key]: e.target.value })
                  }
                  aria-invalid={(key === 'medication_name' && draftHasIssues) || undefined}
                />
              </div>
            ))}
          </div>

          {/* What the medication being typed would trigger, right above the button that adds it. */}
          {draftName && (
            <OrderSafetyPanel safety={draftSafety} filter={draftFindingFilter} readOnly />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={addPrescription}
              disabled={!draftName}
              variant={draftHasIssues ? 'destructive' : 'outline'}
              aria-describedby={draftName ? undefined : 'rx-add-hint'}
            >
              Add prescription
            </Button>
            {!draftName && (
              <p id="rx-add-hint" className="text-sm text-muted-foreground">
                Enter a medication name to add the prescription.
              </p>
            )}
          </div>
        </div>
      </StepSection>

      <StepSection
        title="Lab Orders"
        action={
          unsubmittedCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={submitAllLabOrders}
              disabled={createLabOrder.isPending}
            >
              Submit All ({unsubmittedCount})
            </Button>
          )
        }
      >
        {labOrders.length > 0 && (
          <ul aria-label="Lab orders added" className="divide-y border-y">
            {labOrders.map((order: LabOrder, index: number) => (
              <li
                key={order.labOrderId ?? `${order.test}-${order.priority}-${order.notes ?? ''}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{order.test}</p>
                  <p className="text-sm text-muted-foreground">
                    Priority: {order.priority === 'stat' ? 'STAT' : order.priority}
                  </p>
                </div>
                {order.isSubmitted ? (
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden="true" />
                    Submitted
                  </Badge>
                ) : (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => submitLabOrder(index)}
                      disabled={createLabOrder.isPending}
                    >
                      Submit
                      <span className="sr-only"> {order.test}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeLabOrder(index)}
                    >
                      Remove
                      <span className="sr-only"> {order.test}</span>
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <div
          role="group"
          aria-label="New lab order"
          className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
        >
          <div className="space-y-1.5">
            <Label htmlFor="lab-test">Test</Label>
            <Input
              id="lab-test"
              placeholder="Test name"
              value={newLabOrder.test}
              onChange={(e) => setNewLabOrder({ ...newLabOrder, test: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lab-priority">Priority</Label>
            <Select
              value={newLabOrder.priority}
              onValueChange={(priority) => setNewLabOrder({ ...newLabOrder, priority })}
            >
              <SelectTrigger id="lab-priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="routine">Routine</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="stat">STAT</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" onClick={addLabOrder}>
            Add lab order
          </Button>
        </div>
      </StepSection>

      <StepSection title="Referrals">
        {referrals.length > 0 && (
          <ul aria-label="Referrals added" className="divide-y border-y">
            {referrals.map((referral: Referral, index: number) => (
              <li
                key={`${referral.specialty}-${referral.reason}-${referral.urgency}`}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{referral.specialty}</p>
                  <p className="text-sm text-muted-foreground">{referral.reason}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => removeReferral(index)}
                >
                  Remove
                  <span className="sr-only"> {referral.specialty}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div
          role="group"
          aria-label="New referral"
          className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <div className="space-y-1.5">
            <Label htmlFor="referral-specialty">Specialty</Label>
            <Input
              id="referral-specialty"
              value={newReferral.specialty}
              onChange={(e) => setNewReferral({ ...newReferral, specialty: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="referral-reason">Reason</Label>
            <Input
              id="referral-reason"
              value={newReferral.reason}
              onChange={(e) => setNewReferral({ ...newReferral, reason: e.target.value })}
            />
          </div>
          <Button type="button" variant="outline" onClick={addReferral}>
            Add referral
          </Button>
        </div>
      </StepSection>
    </div>
  );
}
