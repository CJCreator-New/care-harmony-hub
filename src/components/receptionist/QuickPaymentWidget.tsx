import { useState } from 'react';
import { DataError } from '@/components/common/DataStatus';
import { AmountDue } from '@/components/billing/MoneySummary';
import { PatientCombobox } from '@/components/patients/PatientCombobox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { IndianRupee } from 'lucide-react';
import { usePatients } from '@/lib/hooks/patients';
import { useInvoices, useRecordPayment } from '@/hooks/useBilling';
import { CheckoutModal } from '@/components/payments/CheckoutModal';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/format';

type PaymentMethod = 'cash' | 'card' | 'insurance' | 'upi';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi', label: 'UPI' },
  { value: 'insurance', label: 'Insurance' },
];

interface QuickPaymentWidgetProps {
  onPaymentComplete?: () => void;
}

export function QuickPaymentWidget({ onPaymentComplete }: QuickPaymentWidgetProps) {
  const [open, setOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<string>('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [processing, setProcessing] = useState(false);

  const patients = usePatients();
  const { data: invoices, isError: invoicesError, refetch: refetchInvoices } = useInvoices();
  const recordPayment = useRecordPayment();
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [pendingPayments, setPendingPayments] = useState<any[]>([]);
  const [pendingAmount, setPendingAmount] = useState<number>(0);

  // Get outstanding invoices for selected patient
  const patientInvoices = (invoices ?? []).filter(
    (inv) =>
      inv.patient_id === selectedPatient && (inv.status === 'pending' || inv.status === 'partial')
  );

  const totalOutstanding = patientInvoices.reduce(
    (sum, inv) => sum + (inv.total - inv.paid_amount),
    0
  );

  const handlePayment = async () => {
    if (!selectedPatient) {
      toast.error('Choose a patient');
      return;
    }

    if (!paymentAmount) {
      toast.error('Enter the amount received');
      return;
    }

    const amount = parseFloat(paymentAmount);
    if (amount <= 0) {
      toast.error('Enter an amount above ₹0');
      return;
    }

    setProcessing(true);
    try {
      if (patientInvoices.length === 0) {
        toast.error('This patient has no unpaid invoice');
        return;
      }

      const boundedAmount = Math.min(amount, totalOutstanding);

      // Record payment for outstanding invoices
      let remainingAmount = boundedAmount;
      const payments = [];

      for (const invoice of patientInvoices) {
        if (remainingAmount <= 0) break;

        const outstandingForInvoice = Math.max(invoice.total - invoice.paid_amount, 0);
        const paymentForInvoice = Math.min(remainingAmount, outstandingForInvoice);
        payments.push({
          invoice_id: invoice.id,
          amount: paymentForInvoice,
          payment_method: paymentMethod,
          notes: `Quick payment via receptionist dashboard`,
        });

        remainingAmount -= paymentForInvoice;
      }

      if (paymentMethod === 'card') {
        // Open card modal and defer recording until capture completes
        setPendingPayments(payments);
        setPendingAmount(boundedAmount);
        setCardModalOpen(true);
        // Nothing has been charged or saved at this point, so do not say that it has.
        toast.info(`Card payment of ${formatCurrency(boundedAmount)} is not recorded yet`, {
          description: 'It is saved only after the card is charged.',
        });
      } else {
        // Record payments for non-card methods immediately
        for (const payment of payments) {
          await recordPayment.mutateAsync({
            invoiceId: payment.invoice_id,
            amount: payment.amount,
            paymentMethod: payment.payment_method,
            notes: payment.notes,
          });
        }
        toast.success(`Payment of ${formatCurrency(boundedAmount)} recorded`);
      }
      setOpen(false);
      setSelectedPatient('');
      setPaymentAmount('');
      setPaymentMethod('cash');
      onPaymentComplete?.();
    } catch (error) {
      toast.error('Payment not recorded');
    } finally {
      setProcessing(false);
    }
  };

  const handleCardSuccess = async () => {
    // After card capture, record payments with a synthetic reference
    for (const payment of pendingPayments) {
      const payload = {
        invoiceId: payment.invoice_id,
        amount: payment.amount,
        paymentMethod: 'card',
        notes: payment.notes || 'Card payment (receptionist)',
      };
      await recordPayment.mutateAsync(payload);
    }
    setPendingPayments([]);
    setPendingAmount(0);
  };

  const typedAmount = parseFloat(paymentAmount) || 0;

  return (
    <>
      <Button variant="outline" className="w-full justify-start" onClick={() => setOpen(true)}>
        <IndianRupee />
        Take a payment
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Take a payment</DialogTitle>
            <DialogDescription>
              It goes against the patient's unpaid invoices, one after another.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="quick-payment-patient">Patient</Label>
              <PatientCombobox
                id="quick-payment-patient"
                aria-required
                patients={patients}
                value={selectedPatient}
                onValueChange={setSelectedPatient}
              />
            </div>

            {selectedPatient &&
              (invoicesError ? (
                <DataError resource="invoices" onRetry={() => void refetchInvoices()} />
              ) : !invoices ? (
                <Skeleton className="h-24" />
              ) : (
                <AmountDue label="Outstanding" amount={totalOutstanding}>
                  {patientInvoices.length === 0
                    ? 'No unpaid invoices'
                    : `${patientInvoices.length} unpaid ${patientInvoices.length === 1 ? 'invoice' : 'invoices'}`}
                </AmountDue>
              ))}

            <div className="space-y-2">
              <p className="text-sm font-medium" aria-hidden="true">
                Method
              </p>
              <SegmentedControl
                label="Payment method"
                className="flex-wrap"
                value={paymentMethod}
                onValueChange={setPaymentMethod}
                options={METHODS}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="quick-payment-amount">Amount received (₹)</Label>
              <Input
                id="quick-payment-amount"
                type="number"
                inputMode="decimal"
                step="1"
                min="1"
                className="tabular-nums"
                aria-describedby="quick-payment-remaining"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                required
              />
              <p id="quick-payment-remaining" className="text-sm text-muted-foreground">
                {typedAmount > 0 &&
                  totalOutstanding > 0 &&
                  (typedAmount > totalOutstanding
                    ? `More than is owed: only ${formatCurrency(totalOutstanding)} is recorded.`
                    : `${formatCurrency(totalOutstanding - typedAmount)} still to pay after this.`)}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <CheckoutModal
              open={cardModalOpen}
              onOpenChange={setCardModalOpen}
              amount={pendingAmount}
              invoiceId={
                pendingPayments.length > 0
                  ? pendingPayments[0].invoice_id || pendingPayments[0].invoiceId
                  : null
              }
              onSuccess={handleCardSuccess}
            />
            <Button
              onClick={handlePayment}
              loading={processing}
              disabled={!selectedPatient || typedAmount <= 0 || processing}
            >
              {paymentMethod === 'card' ? 'Continue to card' : 'Record payment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
