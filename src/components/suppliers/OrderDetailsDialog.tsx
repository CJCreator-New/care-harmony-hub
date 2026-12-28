import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { dateText } from '@/components/inventory/stock';
import { SaveProblem } from '@/components/inventory/SaveProblem';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { useSave } from '@/hooks/useStock';
import { formatCurrency } from '@/lib/currency';

import { closeOrder, hasArrivals, isOpenOrder, orderAsText, type PurchaseOrder } from './orders';
import { OrderStatusBadge } from './OrderStatusBadge';

interface OrderDetailsDialogProps {
  order: PurchaseOrder | null;
  onClose: () => void;
}

/** What is on an order, what has come, and the text to send to the supplier. */
export function OrderDetailsDialog({ order, onClose }: OrderDetailsDialogProps) {
  const { hospital } = useAuth();
  const { run, problem } = useSave(closeOrder);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderAsText(order!, hospital?.name ?? ''));
      toast.success('Copied. Paste it into an email or a message to the supplier.');
    } catch {
      toast.error('Could not copy. Select the list and copy it by hand.');
    }
  };
  const close = async (reason: string) => {
    const saved = await run(order!, reason);
    if (!saved) {
      toast.error('Not saved. Try again.');
      throw new Error('not saved');
    }
    toast.success(`${order!.order_number} ${hasArrivals(order!) ? 'closed' : 'cancelled'}`);
    onClose();
  };
  const isPart = !!order && hasArrivals(order);

  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {order && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
                <span className="identifier">{order.order_number}</span>
                <OrderStatusBadge order={order} />
              </DialogTitle>
              <DialogDescription>
                {order.supplier?.name ?? 'Supplier not recorded'}, {dateText(order.ordered_at)}
                {order.expected_delivery_date &&
                  `, needed by ${dateText(order.expected_delivery_date)}`}
              </DialogDescription>
            </DialogHeader>
            <ul aria-label="Items on this order" className="divide-y rounded-lg border text-sm">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{item.item_name}</p>
                    <p className="text-muted-foreground">
                      {item.quantity.toLocaleString('en-IN')} ordered,{' '}
                      {(item.received_quantity ?? 0).toLocaleString('en-IN')} received
                    </p>
                  </div>
                  <span className="shrink-0 tabular-nums">{formatCurrency(item.total)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-4 px-4 py-3 font-medium">
                Total <span className="tabular-nums">{formatCurrency(order.total_amount)}</span>
              </li>
            </ul>
            {order.notes && (
              <p className="whitespace-pre-line break-words text-sm text-muted-foreground">
                {order.notes}
              </p>
            )}
            <SaveProblem problem={problem} />
            <DialogFooter>
              {isOpenOrder(order) && (
                <ConfirmDestructiveAction
                  trigger={
                    <Button type="button" variant="ghost" className="text-destructive sm:mr-auto">
                      {isPart ? 'The rest will not come' : 'Cancel order'}
                    </Button>
                  }
                  title={isPart ? 'Close this order without the rest?' : 'Cancel this order?'}
                  description={`${order.order_number}. The app does not tell the supplier: do that yourself.`}
                  confirmLabel={isPart ? 'Close order' : 'Cancel order'}
                  reasonLabel="Reason (shown on the order)"
                  onConfirm={close}
                />
              )}
              <Button type="button" variant="outline" onClick={() => void copy()}>
                <Copy aria-hidden="true" />
                Copy for the supplier
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
