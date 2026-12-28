/**
 * EnhancedPaymentModal.tsx
 * Takes one payment, or several by different methods, against an invoice.
 *
 * Implements:
 * - Multi-method split payments (e.g. Card + UPI + Cash, or Partial Insurance Copay)
 * - Real-time tender balance & change calculation
 * - Mandatory transaction references for electronic tenders
 * - Post-payment receipt launch
 */

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { AmountDue, MoneyLines, type MoneyLine } from '@/components/billing/MoneySummary';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { AlertCircle, HandCoins, Plus, Trash2 } from 'lucide-react';
import { Invoice, Payment, useRecordPayment } from '@/hooks/useBilling';
import { SplitTenderItem, calculateSplitPaymentSummary } from '@/lib/clinical/billingCycleRules';
import { formatCurrency } from '@/lib/format';
import { toast } from 'sonner';

const METHODS: { value: SplitTenderItem['method']; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'insurance', label: 'Insurance' },
];

interface EnhancedPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  onPaymentSuccess: (invoice: Invoice, recordedPayments: Payment[]) => void;
}

export function EnhancedPaymentModal({
  open,
  onOpenChange,
  invoice,
  onPaymentSuccess,
}: EnhancedPaymentModalProps) {
  const recordPayment = useRecordPayment();
  const [isProcessing, setIsProcessing] = useState(false);

  const balance = invoice ? Math.max(0, invoice.total - invoice.paid_amount) : 0;

  const [tenders, setTenders] = useState<SplitTenderItem[]>([
    {
      id: 't-1',
      method: 'cash',
      amount: balance,
      referenceNumber: '',
    },
  ]);

  // Reset tenders with default balance when opening
  useEffect(() => {
    if (open && invoice) {
      const initialBalance = Math.max(0, invoice.total - invoice.paid_amount);
      setTenders([
        {
          id: `t-${Date.now()}`,
          method: 'cash',
          amount: initialBalance,
          referenceNumber: '',
        },
      ]);
    }
  }, [open, invoice?.id, invoice?.paid_amount]);

  if (!invoice) return null;

  const summary = calculateSplitPaymentSummary(balance, tenders);

  const handleAddTender = () => {
    const remainingToAllocate = summary.remainingBalance > 0 ? summary.remainingBalance : 0;
    setTenders((prev) => [
      ...prev,
      {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        method: 'card',
        amount: remainingToAllocate,
        referenceNumber: '',
      },
    ]);
  };

  const handleRemoveTender = (id: string) => {
    if (tenders.length <= 1) return;
    setTenders((prev) => prev.filter((t) => t.id !== id));
  };

  const handleUpdateTender = (id: string, updates: Partial<SplitTenderItem>) => {
    setTenders((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  };

  const handleProcessPayment = async () => {
    if (summary.hasErrors || summary.totalTendered <= 0) {
      toast.error(summary.errorMessage || 'Check the payment amounts.');
      return;
    }

    setIsProcessing(true);
    const recordedPayments: Payment[] = [];

    try {
      for (const tender of tenders) {
        if (tender.amount <= 0) continue;

        // If tender is cash and provided change, only record the amount applied towards balance
        const actualAppliedAmount =
          tender.method === 'cash' && summary.changeDue > 0
            ? Math.max(0.01, tender.amount - summary.changeDue)
            : tender.amount;

        const result = await recordPayment.mutateAsync({
          invoiceId: invoice.id,
          amount: actualAppliedAmount,
          paymentMethod: tender.method,
          referenceNumber: tender.referenceNumber?.trim() || undefined,
          notes:
            tender.notes?.trim() ||
            (tender.method === 'cash' && summary.changeDue > 0
              ? `Cash tendered: ₹${tender.amount.toFixed(2)}, Change returned: ₹${summary.changeDue.toFixed(2)}`
              : undefined),
        });

        if (result) {
          recordedPayments.push(result);
        }
      }

      toast.success('Payment recorded');
      onOpenChange(false);
      onPaymentSuccess(
        {
          ...invoice,
          paid_amount: invoice.paid_amount + summary.totalTendered - summary.changeDue,
          status: summary.isFullySettled ? 'paid' : 'partial',
        },
        recordedPayments
      );
    } catch (err: any) {
      toast.error(`Payment not recorded: ${err.message || 'Unknown error'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const totals: MoneyLine[] = [
    { label: 'Received now', value: summary.totalTendered },
    { label: 'Still to pay after this', value: summary.remainingBalance, isTotal: true },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Take a payment</DialogTitle>
          <DialogDescription>
            For {invoice.patient?.first_name} {invoice.patient?.last_name}, MRN{' '}
            <span className="identifier">{invoice.patient?.mrn}</span>.
          </DialogDescription>
        </DialogHeader>

        <AmountDue label="Balance due" amount={balance}>
          Invoice <span className="identifier">{invoice.invoice_number}</span>
        </AmountDue>

        <div className="space-y-4">
          <div className="divide-y">
            {tenders.map((tender, index) => {
              const isElectronic = ['card', 'upi', 'bank_transfer'].includes(tender.method);
              const isSplit = tenders.length > 1;
              return (
                <fieldset key={tender.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
                  <legend className={isSplit ? 'float-left text-sm font-medium' : 'sr-only'}>
                    Payment {index + 1}
                  </legend>
                  {isSplit && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveTender(tender.id)}
                      >
                        <Trash2 />
                        Remove<span className="sr-only"> payment {index + 1}</span>
                      </Button>
                    </div>
                  )}
                  <div className="clear-both space-y-2">
                    <p className="text-sm font-medium" aria-hidden="true">
                      Method
                    </p>
                    <SegmentedControl
                      label={`Method for payment ${index + 1}`}
                      className="flex-wrap"
                      value={tender.method}
                      onValueChange={(method) => handleUpdateTender(tender.id, { method })}
                      options={METHODS}
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor={`${tender.id}-amount`}>Amount (₹)</Label>
                      <Input
                        id={`${tender.id}-amount`}
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0"
                        className="tabular-nums"
                        value={tender.amount || ''}
                        onChange={(e) =>
                          handleUpdateTender(tender.id, { amount: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                    {isElectronic && (
                      <div className="space-y-2">
                        <Label htmlFor={`${tender.id}-reference`}>Transaction reference</Label>
                        <Input
                          id={`${tender.id}-reference`}
                          className="identifier"
                          autoComplete="off"
                          aria-required="true"
                          aria-describedby={`${tender.id}-reference-help`}
                          value={tender.referenceNumber || ''}
                          onChange={(e) =>
                            handleUpdateTender(tender.id, { referenceNumber: e.target.value })
                          }
                        />
                        <p
                          id={`${tender.id}-reference-help`}
                          className="text-xs text-muted-foreground"
                        >
                          UTR, authorisation code or slip number
                        </p>
                      </div>
                    )}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleAddTender}>
            <Plus />
            Split between methods
          </Button>
        </div>

        <div aria-live="polite" className="space-y-3">
          <MoneyLines lines={totals} />
          {summary.changeDue > 0 && (
            <Alert variant="warning" role="status">
              <HandCoins />
              <AlertTitle>Give {formatCurrency(summary.changeDue)} change</AlertTitle>
              <AlertDescription>
                Only the balance due is recorded against the invoice.
              </AlertDescription>
            </Alert>
          )}
          {summary.hasErrors && summary.errorMessage && (
            <p className="flex gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {summary.errorMessage}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isProcessing}>
            Cancel
          </Button>
          <Button
            onClick={handleProcessPayment}
            loading={isProcessing}
            disabled={isProcessing || summary.hasErrors || summary.totalTendered <= 0}
          >
            Record {formatCurrency(summary.totalTendered)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
