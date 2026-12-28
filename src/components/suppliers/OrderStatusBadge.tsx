import { Badge } from '@/components/ui/badge';

import { hasArrivals, type PurchaseOrder } from './orders';

/** Where an order is. "Shipped" is an old status: it also means that the goods are on their way. */
export function OrderStatusBadge({ order }: { order: PurchaseOrder }) {
  if (order.status === 'cancelled') return <Badge variant="secondary">Cancelled</Badge>;
  if (order.status === 'received') return <Badge variant="success">Received</Badge>;
  if (hasArrivals(order)) return <Badge variant="warning">Part received</Badge>;
  if (order.status === 'pending') return <Badge variant="warning">Not sent yet</Badge>;
  return <Badge variant="info">Waiting for delivery</Badge>;
}
