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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TriangleAlert } from 'lucide-react';
import { usePatient } from '@/lib/hooks/patients';
import { formatCurrency } from '@/lib/format';
import { toast } from 'sonner';
import { DischargePatient, ReasonField } from './DischargeDialogParts';

export interface FinancialClearanceModalProps {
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

export function FinancialClearanceModal({
  open,
  onOpenChange,
  workflow,
  onApprove,
  onReject,
  isLoading = false,
}: FinancialClearanceModalProps) {
  const { data: patient } = usePatient(workflow?.patient_id || '');

  // Estimated itemized bill line items
  const [bedDays, setBedDays] = useState(3);
  const dailyBedRate = 350;
  const roomTotal = bedDays * dailyBedRate;
  const pharmacyTotal = 285.5;
  const labTotal = 340.0;
  const consultationTotal = 450.0;
  const totalGross = roomTotal + pharmacyTotal + labTotal + consultationTotal;

  // Insurance & Copay
  const insuranceCoveragePercent = 80;
  const insuranceCoveredAmount = (totalGross * insuranceCoveragePercent) / 100;
  const patientBalanceDue = totalGross - insuranceCoveredAmount;

  // Settlement inputs
  const [settlementStatus, setSettlementStatus] = useState<
    'paid_in_full' | 'guarantee_of_payment' | 'charity_hardship' | 'billing_hold'
  >('paid_in_full');
  const [paymentMethod, setPaymentMethod] = useState('Credit Card');
  const [transactionRef, setTransactionRef] = useState('TXN-8849-CONF');
  const [billingNotes, setBillingNotes] = useState('');

  // Rejection handling
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    if (open) {
      setShowRejectForm(false);
      setRejectReason('');
      setBillingNotes('');
    }
  }, [open]);

  if (!workflow) return null;

  const handleConfirmApprove = async () => {
    if (settlementStatus === 'billing_hold') {
      toast.error('Cannot approve discharge clearance while billing status is on Hold.');
      return;
    }

    const financialPayload: Record<string, unknown> = {
      itemizedSummary: {
        bedDays,
        roomTotal,
        pharmacyTotal,
        labTotal,
        consultationTotal,
        totalGross,
        insuranceCoveredAmount,
        patientBalanceDue,
      },
      settlementStatus,
      paymentMethod,
      transactionRef: transactionRef.trim() || null,
      billingNotes:
        billingNotes.trim() || 'Discharge billing finalized and patient balance settled.',
      clearedAt: new Date().toISOString(),
    };

    await onApprove(workflow.id, {
      financialClearance: financialPayload,
    });
  };

  const handleConfirmReject = async () => {
    if (rejectReason.trim().length < 5) {
      toast.error('Enter a substantive rejection reason (at least 5 characters).');
      return;
    }

    await onReject(workflow.id, rejectReason.trim(), 'administrative');
  };

  const charges = [
    {
      name: 'Room and board',
      detail: `${bedDays} days at ${formatCurrency(dailyBedRate)} a day (general medical/surgical bed)`,
      amount: roomTotal,
    },
    {
      name: 'Pharmacy and dispensed medications',
      detail: 'Inpatient and take-home medications',
      amount: pharmacyTotal,
    },
    { name: 'Laboratory', detail: 'CBC, BMP, cardiac troponin', amount: labTotal },
    {
      name: 'Consultation fees',
      detail: 'Attending inpatient daily visits',
      amount: consultationTotal,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {showRejectForm ? 'Return discharge to pharmacy' : 'Clear the discharge bill'}
          </DialogTitle>
          <DialogDescription>
            {showRejectForm
              ? 'Document financial discrepancy or insurance formulary denial requiring adjustment of medication orders.'
              : 'Check the charges and insurance, then record how the balance was settled.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <DischargePatient
            patientId={workflow.patient_id}
            facts={[
              { label: 'Primary payer', value: patient?.insurance_provider || 'Not recorded' },
              {
                label: 'Policy number',
                value: patient?.insurance_policy_number ? (
                  <span className="identifier">{patient.insurance_policy_number}</span>
                ) : (
                  'Not recorded'
                ),
              },
            ]}
          />

          {!showRejectForm ? (
            <>
              <Alert variant="warning">
                <TriangleAlert />
                <AlertDescription className="mb-0.5 font-semibold">
                  These amounts are examples, not this patient's bill
                </AlertDescription>
                <AlertDescription>
                  The charges, the insurance share and the receipt number below are the same for
                  every patient. Check the invoice before you clear the discharge.
                </AlertDescription>
              </Alert>

              <section aria-labelledby="discharge-charges" className="space-y-2">
                <h3 id="discharge-charges" className="text-base font-semibold">
                  Charges
                </h3>
                <dl className="divide-y rounded-xl border text-sm">
                  {charges.map((charge) => (
                    <div
                      key={charge.name}
                      className="flex items-start justify-between gap-4 px-4 py-3"
                    >
                      <dt className="min-w-0">
                        <span className="block font-medium">{charge.name}</span>
                        <span className="block text-muted-foreground">{charge.detail}</span>
                      </dt>
                      <dd className="shrink-0 tabular-nums">{formatCurrency(charge.amount)}</dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-4 px-4 py-3 font-semibold">
                    <dt>Total</dt>
                    <dd className="tabular-nums">{formatCurrency(totalGross)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 px-4 py-3">
                    <dt>Insurance pays ({insuranceCoveragePercent}%)</dt>
                    <dd className="tabular-nums">{formatCurrency(insuranceCoveredAmount * -1)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4 px-4 py-3 font-semibold">
                    <dt>Patient balance due (copay and deductible)</dt>
                    <dd className="shrink-0 text-xl tabular-nums">
                      {formatCurrency(patientBalanceDue)}
                    </dd>
                  </div>
                </dl>
              </section>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="settlement-status">Settlement *</Label>
                  <Select
                    value={settlementStatus}
                    onValueChange={(val: any) => setSettlementStatus(val)}
                  >
                    <SelectTrigger id="settlement-status" aria-describedby="settlement-note">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid_in_full">Paid in full (copay collected)</SelectItem>
                      <SelectItem value="guarantee_of_payment">
                        Guaranteed by secondary payer
                      </SelectItem>
                      <SelectItem value="charity_hardship">
                        Hospital charity care or hardship exemption
                      </SelectItem>
                      <SelectItem value="billing_hold">
                        Billing hold (dispute or pending approval)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {settlementStatus === 'billing_hold' && (
                    <p id="settlement-note" className="text-sm font-medium text-destructive">
                      Cannot approve discharge clearance while billing status is on Hold.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="payment-method">Payment method</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger id="payment-method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Credit Card">Credit or debit card</SelectItem>
                      <SelectItem value="Cash">Cash at billing counter</SelectItem>
                      <SelectItem value="Bank Transfer">Bank transfer</SelectItem>
                      <SelectItem value="Insurance Direct">Paid in full by insurer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="txn-ref">Receipt or transaction number</Label>
                  <Input
                    id="txn-ref"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    className="identifier"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="billing-notes">Billing notes</Label>
                  <Input
                    id="billing-notes"
                    value={billingNotes}
                    onChange={(e) => setBillingNotes(e.target.value)}
                    placeholder="Receipt given to patient's daughter"
                  />
                </div>
              </div>
            </>
          ) : (
            <ReasonField
              id="bill-reject-reason"
              label="Return rationale"
              value={rejectReason}
              onValueChange={setRejectReason}
              example="Prior authorization denied for brand name discharge anticoagulant; pharmacy must switch to formulary generic."
            />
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
              Return to pharmacy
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
              <Button
                type="button"
                onClick={handleConfirmApprove}
                loading={isLoading}
                disabled={settlementStatus === 'billing_hold'}
              >
                Approve billing clearance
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
              Back to the bill
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmReject}
              loading={isLoading}
              disabled={rejectReason.trim().length < 5}
            >
              Return to pharmacy
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
