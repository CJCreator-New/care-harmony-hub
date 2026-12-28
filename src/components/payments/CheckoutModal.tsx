import { useId, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { AmountDue } from '@/components/billing/MoneySummary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCapturePayment } from '@/hooks/usePayments';
import { formatCurrency } from '@/lib/format';

interface CheckoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  amount: number;
  invoiceId: string | null;
  onSuccess?: (ref?: string) => void;
}

export function CheckoutModal({
  open,
  onOpenChange,
  amount,
  invoiceId,
  onSuccess,
}: CheckoutModalProps) {
  const id = useId();
  const [cardNumber, setCardNumber] = useState('');
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const capture = useCapturePayment();

  const handlePay = async () => {
    if (!invoiceId) return;
    try {
      await capture.mutateAsync({
        invoiceId,
        amount,
        paymentMethod: 'card',
        card: { number: cardNumber, name, expiry, cvv },
        notes: 'Card payment via CheckoutModal',
      });

      onOpenChange(false);
      onSuccess?.();
    } catch (err) {
      // mutation shows toast
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Card payment</DialogTitle>
          <DialogDescription>Enter the details as they are printed on the card.</DialogDescription>
        </DialogHeader>

        <AmountDue label="Amount to charge" amount={amount} />

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handlePay();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${id}-number`}>Card number</Label>
            <Input
              id={`${id}-number`}
              inputMode="numeric"
              autoComplete="cc-number"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>Name on card</Label>
            <Input
              id={`${id}-name`}
              autoComplete="cc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${id}-expiry`}>Expiry (MM/YY)</Label>
              <Input
                id={`${id}-expiry`}
                inputMode="numeric"
                autoComplete="cc-exp"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-cvv`}>Security code (CVV)</Label>
              <Input
                id={`${id}-cvv`}
                inputMode="numeric"
                autoComplete="cc-csc"
                value={cvv}
                onChange={(e) => setCvv(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={capture.isPending}
              disabled={!cardNumber || !name || !expiry || !cvv || capture.isPending}
            >
              Charge {formatCurrency(amount)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
