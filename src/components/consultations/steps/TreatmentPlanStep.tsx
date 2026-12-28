import { useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

import { MedicineForm } from '@/components/prescriptions/MedicineForm';
import { OrderSafetyPanel } from '@/components/prescriptions/OrderSafetyPanel';
import { EMPTY_MEDICINE, isTyped, missingFrom } from '@/components/prescriptions/medicine';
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
import {
  toOrderItems,
  useOrderSafety,
  type PatientClinicalContext,
  type UseOrderSafetyReturn,
} from '@/modules/order-safety';
import {
  isSentLabOrder,
  isSentPrescription,
  type LabOrderDraft,
  type PrescriptionDraft,
} from '../finishVisit';
import { addMedicine, NOTHING_TYPED, type TypedOrders } from '../typedOrders';
import type { UpdateVisit, VisitDraft } from '../useVisitDraft';
import { NEEDED } from '../visitRules';
import { StepHeading, StepSection } from './StepSection';

/** What a clinic orders every day. A template adds the tests of its specialty. */
const COMMON_TESTS = [
  'CBC',
  'Fasting blood sugar',
  'HbA1c',
  'Lipid profile',
  'Liver function',
  'Kidney function',
  'TSH',
  'Urine routine',
];

interface TreatmentPlanStepProps {
  data: VisitDraft;
  onUpdate: UpdateVisit;
  /** Rows that are typed and not added yet. The page keeps them, so that no step loses them. */
  typed: TypedOrders;
  onType: (patch: Partial<TypedOrders>) => void;
  /** The doctor tried to go on with an unfinished medicine. */
  showMissing: boolean;
  onShowMissing: (show: boolean) => void;
  /** Check of the medicines that are not sent yet, owned by the page. It also gates completion. */
  orderSafety: UseOrderSafetyReturn;
  patientContext: PatientClinicalContext | null;
  suggestedTests?: readonly string[];
  /** Sends one test to the laboratory now, before the visit is finished. */
  onSendTest: (order: LabOrderDraft) => void;
  isSending: boolean;
}

export function TreatmentPlanStep({
  data,
  onUpdate,
  typed,
  onType,
  showMissing,
  onShowMissing,
  orderSafety,
  patientContext,
  suggestedTests = [],
  onSendTest,
  isSending,
}: TreatmentPlanStepProps) {
  const { prescriptions, lab_orders: labOrders, referrals } = data;
  const { medicine, test, referral } = typed;
  const [isChanging, setIsChanging] = useState(false);

  // The medicine being typed is checked together with the ones on the list, before it is added.
  const draftName = medicine.medication_name.trim();
  const draftItems = useMemo(
    () =>
      draftName
        ? [
            ...toOrderItems(
              prescriptions.filter((item) => !isSentPrescription(item)),
              'rx'
            ),
            ...toOrderItems([medicine], 'draft'),
          ]
        : [],
    [draftName, medicine, prescriptions]
  );
  const draftSafety = useOrderSafety({
    patient: patientContext,
    items: draftItems,
    debounceMs: 400,
    enabled: !!draftName,
    actingRole: 'doctor',
  });
  const isAboutDraft = (finding: { clientItemId?: string; interactingSubject?: string }) =>
    finding.clientItemId === 'draft-0' || finding.interactingSubject === draftName;
  const draftHasIssues = draftSafety.findings.some(
    (finding) => isAboutDraft(finding) && (finding.requiresPhysicianOverride || finding.isHardStop)
  );
  const hasSafetyIssues =
    !!orderSafety.errorMessage ||
    orderSafety.hardStops.length > 0 ||
    orderSafety.unhandledOverrides.length > 0;

  const missing = missingFrom(medicine);
  const addTypedMedicine = () => {
    if (Object.keys(missing).length > 0) {
      onShowMissing(true);
      return;
    }
    addMedicine(onUpdate, medicine);
    onType({ medicine: EMPTY_MEDICINE });
    onShowMissing(false);
    setIsChanging(false);
  };
  const clearMedicine = () => {
    onType({ medicine: EMPTY_MEDICINE });
    onShowMissing(false);
    setIsChanging(false);
  };
  const removeMedicine = (item: PrescriptionDraft) =>
    onUpdate('prescriptions', (now) => now.filter((one) => one !== item));

  const addTest = (name: string) => {
    if (!name.trim()) return;
    onUpdate('lab_orders', (now) => [...now, { ...test, test: name.trim() }]);
    onType({ test: { ...NOTHING_TYPED.test, priority: test.priority } });
  };
  const ordered = new Set(labOrders.map((order) => order.test.toLowerCase()));
  const oneTapTests = [...new Set([...suggestedTests, ...COMMON_TESTS])].filter(
    (name) => !ordered.has(name.toLowerCase())
  );

  const addReferral = () => {
    if (!referral.specialty.trim()) return;
    onUpdate('referrals', (now) => [...now, referral]);
    onType({ referral: NOTHING_TYPED.referral });
  };

  return (
    <div className="space-y-6">
      <StepHeading
        title="Treatment plan"
        description="Your advice, medicines, lab tests and referrals."
      />

      <div className="space-y-2">
        <Label htmlFor="treatment_plan">Treatment plan</Label>
        <Textarea
          id="treatment_plan"
          placeholder="Advice, rest, diet, what to watch for"
          className="min-h-24"
          aria-describedby="treatment_plan-hint"
          value={data.treatment_plan}
          onChange={(e) => onUpdate('treatment_plan', e.target.value)}
        />
        <p id="treatment_plan-hint" className="text-sm text-muted-foreground">
          {NEEDED.plan}
        </p>
      </div>

      <StepSection
        title={
          <>
            Medicines
            {hasSafetyIssues && <Badge variant="emergency">Safety review required</Badge>}
          </>
        }
      >
        {/* Fail-closed order safety (order-safety module): findings + per-finding override */}
        <OrderSafetyPanel safety={orderSafety} />

        {prescriptions.length > 0 && (
          <ul aria-label="Medicines added" className="divide-y border-y">
            {prescriptions.map((item, index) => (
              <li
                key={`${item.medication_name}-${index}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{item.medication_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {[item.dosage, item.frequency, item.duration, item.instructions]
                      .filter(Boolean)
                      .join(', ') || 'No dose, frequency or duration entered'}
                    {item.quantity ? `. Quantity ${item.quantity}` : ''}
                  </p>
                </div>
                {isSentPrescription(item) ? (
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden="true" />
                    Sent to the pharmacy
                  </Badge>
                ) : (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isTyped(medicine)}
                      onClick={() => {
                        onType({ medicine: { ...EMPTY_MEDICINE, ...item } });
                        removeMedicine(item);
                        setIsChanging(true);
                      }}
                    >
                      Change
                      <span className="sr-only"> {item.medication_name}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeMedicine(item)}
                    >
                      Remove
                      <span className="sr-only"> {item.medication_name}</span>
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div role="group" aria-label="New prescription" className="space-y-4">
          <MedicineForm
            value={medicine}
            onChange={(next) => onType({ medicine: next })}
            errors={showMissing ? missing : undefined}
            hasSafetyIssue={draftHasIssues}
          />

          {/* What the medicine being typed would trigger, right above the button that adds it. */}
          {draftName && <OrderSafetyPanel safety={draftSafety} filter={isAboutDraft} readOnly />}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={addTypedMedicine}
              variant={draftHasIssues ? 'destructive' : 'outline'}
            >
              {isChanging ? 'Put it back on the prescription' : 'Add prescription'}
            </Button>
            {isTyped(medicine) && (
              <Button type="button" variant="ghost" onClick={clearMedicine}>
                Clear
              </Button>
            )}
          </div>
        </div>
      </StepSection>

      <StepSection
        title="Lab tests"
        description="Tests go to the laboratory when you complete the visit. Send one now if the patient can give the sample now."
      >
        {labOrders.length > 0 && (
          <ul aria-label="Lab tests added" className="divide-y border-y">
            {labOrders.map((order, index) => (
              <li
                key={order.labOrderId ?? `${order.test}-${index}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{order.test}</p>
                  <p className="text-sm text-muted-foreground">
                    Priority: {PRIORITIES[order.priority] ?? order.priority}
                  </p>
                </div>
                {isSentLabOrder(order) ? (
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden="true" />
                    Sent to the laboratory
                  </Badge>
                ) : (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onSendTest(order)}
                      disabled={isSending}
                    >
                      Send now
                      <span className="sr-only"> {order.test}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        onUpdate('lab_orders', (now) => now.filter((one) => one !== order))
                      }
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
          aria-label="New lab test"
          className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
        >
          <div className="space-y-1.5">
            <Label htmlFor="lab-test">Test</Label>
            <Input
              id="lab-test"
              autoComplete="off"
              value={test.test}
              onChange={(e) => onType({ test: { ...test, test: e.target.value } })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lab-priority">Priority</Label>
            <Select
              value={test.priority}
              onValueChange={(priority) => onType({ test: { ...test, priority } })}
            >
              <SelectTrigger id="lab-priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PRIORITIES).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" onClick={() => addTest(test.test)}>
            Add test
          </Button>
        </div>
        <div role="group" aria-label="Common tests, added in one tap" className="space-y-1.5">
          <p className="text-sm text-muted-foreground">Common tests, added in one tap</p>
          <div className="flex flex-wrap gap-1.5">
            {oneTapTests.map((name) => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => addTest(name)}
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
      </StepSection>

      <StepSection title="Referrals">
        {referrals.length > 0 && (
          <ul aria-label="Referrals added" className="divide-y border-y">
            {referrals.map((one, index) => (
              <li
                key={`${one.specialty}-${index}`}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{one.specialty}</p>
                  <p className="text-sm text-muted-foreground">{one.reason}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => onUpdate('referrals', (now) => now.filter((r) => r !== one))}
                >
                  Remove
                  <span className="sr-only"> {one.specialty}</span>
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
            <Label htmlFor="referral-specialty">Specialty or hospital</Label>
            <Input
              id="referral-specialty"
              value={referral.specialty}
              onChange={(e) => onType({ referral: { ...referral, specialty: e.target.value } })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="referral-reason">Reason</Label>
            <Input
              id="referral-reason"
              value={referral.reason}
              onChange={(e) => onType({ referral: { ...referral, reason: e.target.value } })}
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

const PRIORITIES: Record<string, string> = {
  routine: 'Routine',
  urgent: 'Urgent',
  stat: 'Emergency',
};
