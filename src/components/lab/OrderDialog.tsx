import { useRef, type ReactNode } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { whyNotSaved } from '@/hooks/useLabOrders';

interface OrderDialogProps<T extends { id: string }> {
  /** The dialog is open while there is an order. */
  order: T | null;
  onClose: () => void;
  className?: string;
  children: (order: T) => ReactNode;
}

/**
 * A dialog about one order. The form inside is made anew for every order, so nothing that was
 * typed for one patient can be left standing for the next.
 */
export function OrderDialog<T extends { id: string }>({
  order,
  onClose,
  className,
  children,
}: OrderDialogProps<T>) {
  // The last order stays visible while the dialog closes. Otherwise it would go blank first.
  const last = useRef(order);
  if (order) last.current = order;
  const shown = last.current;
  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={className}>
        {shown && (
          <div key={shown.id} className="contents">
            {children(shown)}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Stands next to the button that did not work. What was typed is still in the form. */
export function NotSaved({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{whyNotSaved(error)}</AlertDescription>
    </Alert>
  );
}
