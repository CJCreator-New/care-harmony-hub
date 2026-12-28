/**
 * CreatePaymentPlanModal.tsx
 * Patient Installment Payment Plan Setup Modal
 *
 * Implements:
 * - Patient and invoice linkage
 * - Configurable down payment & installment frequencies (weekly, bi-weekly, monthly)
 * - Real-time schedule calculation & milestone dates preview
 */

import React, { useState, useEffect } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { DataError } from '@/components/common/DataStatus';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { PatientCombobox } from '@/components/patients/PatientCombobox';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { usePatients } from '@/lib/hooks/patients';
import { useInvoices, Invoice } from '@/hooks/useBilling';
import { usePaymentPlans } from '@/hooks/usePaymentPlans';
import { formatCurrency } from '@/lib/format';
import { addWeeks, addMonths, format } from 'date-fns';
import { toast } from 'sonner';

const FREQUENCIES = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'bi_weekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Monthly' },
] as const;

interface CreatePaymentPlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preselectedInvoice?: Invoice | null;
}

export function CreatePaymentPlanModal({
  open,
  onOpenChange,
  preselectedInvoice,
}: CreatePaymentPlanModalProps) {
  const patients = usePatients();
  const { data: invoices, isError: invoicesError, refetch: refetchInvoices } = useInvoices();
  const { createPaymentPlan } = usePaymentPlans();

  const [patientId, setPatientId] = useState<string>('');
  const [invoiceId, setInvoiceId] = useState<string>('');
  const [totalAmount, setTotalAmount] = useState<string>('');
  const [downPayment, setDownPayment] = useState<string>('0');
  const [frequency, setFrequency] = useState<'weekly' | 'bi_weekly' | 'monthly'>('monthly');
  const [installmentsCount, setInstallmentsCount] = useState<number>(4);
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (preselectedInvoice) {
      setPatientId(preselectedInvoice.patient_id);
      setInvoiceId(preselectedInvoice.id);
      const balance = Math.max(0, preselectedInvoice.total - preselectedInvoice.paid_amount);
      setTotalAmount(balance.toString());
    }
  }, [preselectedInvoice]);

  const patientInvoices = invoices?.filter((inv) => inv.patient_id === patientId) || [];

  const handleInvoiceChange = (invId: string) => {
    setInvoiceId(invId);
    const selected = invoices?.find((i) => i.id === invId);
    if (selected) {
      const balance = Math.max(0, selected.total - selected.paid_amount);
      setTotalAmount(balance.toString());
    }
  };

  const parsedTotal = parseFloat(totalAmount) || 0;
  const parsedDown = Math.min(parsedTotal, parseFloat(downPayment) || 0);
  const remaining = Math.max(0, parsedTotal - parsedDown);
  const installmentAmount =
    installmentsCount > 0 ? Math.round((remaining / installmentsCount) * 100) / 100 : 0;

  // Calculate first due date
  const now = new Date();
  const firstDueDate =
    frequency === 'weekly'
      ? addWeeks(now, 1)
      : frequency === 'bi_weekly'
        ? addWeeks(now, 2)
        : addMonths(now, 1);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!patientId) {
      toast.error('Choose a patient.');
      return;
    }
    if (parsedTotal <= 0) {
      toast.error('Enter a total above ₹0.');
      return;
    }
    if (installmentsCount <= 0) {
      toast.error('Installment count must be at least 1.');
      return;
    }

    createPaymentPlan.mutate(
      {
        patient_id: patientId,
        invoice_id: invoiceId || undefined,
        total_amount: parsedTotal,
        down_payment: parsedDown > 0 ? parsedDown : undefined,
        installment_amount: installmentAmount,
        installment_frequency: frequency,
        total_installments: installmentsCount,
        notes: notes || undefined,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          setDownPayment('0');
          setNotes('');
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Set up a payment plan</DialogTitle>
          <DialogDescription>Split what a patient owes into installments.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="plan-patient">Patient</Label>
            <PatientCombobox
              id="plan-patient"
              aria-required
              patients={patients}
              value={patientId}
              onValueChange={setPatientId}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="plan-invoice">Invoice (optional)</Label>
            <Select
              value={invoiceId}
              onValueChange={handleInvoiceChange}
              disabled={patientInvoices.length === 0}
            >
              <SelectTrigger id="plan-invoice">
                <SelectValue
                  placeholder={
                    !patientId
                      ? 'Choose the patient first'
                      : patientInvoices.length > 0
                        ? 'Choose an invoice'
                        : 'No invoices for this patient'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {patientInvoices.map((inv) => (
                  <SelectItem key={inv.id} value={inv.id}>
                    {inv.invoice_number}, {formatCurrency(inv.total - inv.paid_amount)} due
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {invoicesError && (
              <DataError resource="invoices" onRetry={() => void refetchInvoices()} />
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="plan-total">Total to pay (₹)</Label>
              <Input
                id="plan-total"
                type="number"
                inputMode="decimal"
                min="1"
                step="1"
                className="tabular-nums"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="plan-down">Paid up front (₹)</Label>
              <Input
                id="plan-down"
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                className="tabular-nums"
                value={downPayment}
                onChange={(e) => setDownPayment(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium" aria-hidden="true">
              How often
            </p>
            <SegmentedControl
              label="How often"
              className="flex-wrap"
              value={frequency}
              onValueChange={setFrequency}
              options={[...FREQUENCIES]}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="plan-count">Number of installments</Label>
            <Select
              value={installmentsCount.toString()}
              onValueChange={(val) => setInstallmentsCount(parseInt(val, 10))}
            >
              <SelectTrigger id="plan-count">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['2', '3', '4', '6', '12'].map((count) => (
                  <SelectItem key={count} value={count}>
                    {count} installments
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {parsedTotal > 0 && (
            <div aria-live="polite" className="rounded-xl bg-muted px-4 py-3">
              <MoneyLines
                lines={[
                  { label: 'Paid up front', value: parsedDown },
                  { label: 'Left to pay in installments', value: remaining },
                  { label: 'First installment due', value: format(firstDueDate, 'd MMM yyyy') },
                  {
                    label: `${installmentsCount} installments of`,
                    value: installmentAmount,
                    isTotal: true,
                  },
                ]}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="plan-notes">Notes or terms (optional)</Label>
            <Textarea
              id="plan-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createPaymentPlan.isPending}
              disabled={createPaymentPlan.isPending || parsedTotal <= 0}
            >
              Create payment plan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
