/**
 * RecordInstallmentModal.tsx
 * In-table action to record scheduled installment payments for active plans
 */

import React, { useState } from 'react';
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
import { AmountDue } from '@/components/billing/MoneySummary';
import { usePaymentPlans } from '@/hooks/usePaymentPlans';
import { formatCurrency } from '@/lib/format';
import { toast } from 'sonner';

interface RecordInstallmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: any | null;
}

export function RecordInstallmentModal({ open, onOpenChange, plan }: RecordInstallmentModalProps) {
  const { recordPayment } = usePaymentPlans();
  const [amount, setAmount] = useState<string>('');

  React.useEffect(() => {
    if (plan && open) {
      setAmount(plan.installment_amount?.toString() || '');
    }
  }, [plan, open]);

  if (!plan) return null;

  const parsedAmount = parseFloat(amount) || 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (parsedAmount <= 0) {
      toast.error('Enter an amount above ₹0.');
      return;
    }

    recordPayment.mutate(
      {
        planId: plan.id,
        amount: parsedAmount,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          toast.success(`Installment of ${formatCurrency(parsedAmount)} recorded`);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Collect an installment</DialogTitle>
          <DialogDescription>
            From {plan.patient?.first_name} {plan.patient?.last_name}. The remaining balance goes
            down by this amount.
          </DialogDescription>
        </DialogHeader>

        <AmountDue label="Remaining balance" amount={plan.remaining_balance}>
          {plan.paid_installments || 0} of {plan.total_installments} installments paid on a plan of{' '}
          <span className="tabular-nums">{formatCurrency(plan.total_amount)}</span>
        </AmountDue>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="inst-amount">Amount received (₹)</Label>
            <Input
              id="inst-amount"
              type="number"
              inputMode="decimal"
              step="0.5"
              min="1"
              className="tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={recordPayment.isPending}
              disabled={recordPayment.isPending || parsedAmount <= 0}
            >
              Record {formatCurrency(parsedAmount)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
