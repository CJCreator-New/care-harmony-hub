import { useState } from 'react';
import { Building2, Package, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { dateText } from '@/components/inventory/stock';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { OrderDetailsDialog } from '@/components/suppliers/OrderDetailsDialog';
import { OrderDialog } from '@/components/suppliers/OrderDialog';
import { OrderStatusBadge } from '@/components/suppliers/OrderStatusBadge';
import { ReceiveDialog } from '@/components/suppliers/ReceiveDialog';
import { SupplierDialog } from '@/components/suppliers/SupplierDialog';
import {
  hasArrivals,
  isOpenOrder,
  markSent,
  orderHistory,
  type PurchaseOrder,
} from '@/components/suppliers/orders';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonTable } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSave, useStock } from '@/hooks/useStock';
import {
  FINISHED_ORDERS_SHOWN,
  usePurchaseOrders,
  useSuppliers,
  type Supplier,
} from '@/hooks/useSuppliers';
import { formatCurrency } from '@/lib/currency';
import { formatPhone } from '@/lib/format/phone';

const NOT_RECORDED = 'Not recorded';

const itemsText = ({ items }: PurchaseOrder) => {
  const ordered = items.reduce((sum, item) => sum + item.quantity, 0);
  const came = items.reduce((sum, item) => sum + (item.received_quantity ?? 0), 0);
  return `${items.length} ${items.length === 1 ? 'item' : 'items'}${
    came > 0 ? `, ${came.toLocaleString('en-IN')} of ${ordered.toLocaleString('en-IN')} came` : ''
  }`;
};

export default function SuppliersPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [supplier, setSupplier] = useState<Supplier | 'new' | null>(null);
  const [isOrdering, setIsOrdering] = useState(false);
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const suppliers = useSuppliers();
  const orders = usePurchaseOrders();
  const stock = useStock();
  const sending = useSave(markSent);

  const found = suppliers.data?.filter((one) =>
    `${one.name} ${one.contact_person ?? ''}`.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const open = orders.data?.filter(isOpenOrder) ?? [];
  // Finished orders need nobody, so they go last. The rest keep the newest first.
  const rows = [...open, ...(orders.data?.filter((order) => !isOpenOrder(order)) ?? [])];
  const notSent = open.filter((order) => order.status === 'pending' && !hasArrivals(order)).length;

  const send = async (order: PurchaseOrder) => {
    if (await sending.run(order)) toast.success(`${order.order_number} marked as sent`);
    else toast.error(`${order.order_number} was not changed. Try again.`);
  };

  const details = (order: PurchaseOrder) => (
    <button
      type="button"
      className="identifier text-left text-primary hover:underline"
      onClick={() => setOpenId(order.id)}
    >
      <span className="sr-only">Open order </span>
      {order.order_number}
    </button>
  );
  const actions = (order: PurchaseOrder) => {
    if (!isOpenOrder(order)) return null;
    const forOrder = <span className="sr-only">: order {order.order_number}</span>;
    return (
      <>
        {order.status === 'pending' && !hasArrivals(order) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void send(order)}
            disabled={sending.isPending}
          >
            Mark as sent{forOrder}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setReceiving(order)}>
          Receive{forOrder}
        </Button>
      </>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Suppliers"
          description={
            orders.isError
              ? 'Order counts unavailable'
              : orders.data
                ? `${open.length} open ${open.length === 1 ? 'order' : 'orders'}, ${notSent} not sent yet`
                : 'Counting orders'
          }
          actions={
            <>
              <Button variant="outline" onClick={() => setSupplier('new')}>
                Add supplier
              </Button>
              <Button
                onClick={() => setIsOrdering(true)}
                disabled={!stock.products || !orders.data}
              >
                <Plus aria-hidden="true" />
                New order
              </Button>
            </>
          }
        />

        <Tabs defaultValue="orders">
          <TabsList>
            <TabsTrigger value="orders">Purchase orders</TabsTrigger>
            <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
          </TabsList>

          <TabsContent value="orders" className="space-y-4">
            {stock.isError && (
              <DataError
                resource="the stock list, which a new order needs"
                onRetry={() => void stock.refetch()}
              />
            )}
            {orders.isError ? (
              <DataError resource="purchase orders" onRetry={() => void orders.refetch()} />
            ) : orders.isLoading ? (
              <div role="status" aria-label="Loading purchase orders">
                <SkeletonTable rows={6} columns={5} />
              </div>
            ) : rows.length === 0 ? (
              <div className="surface">
                <EmptyState
                  icon={Package}
                  title="No purchase orders"
                  description="Orders you save show here until everything has come."
                />
              </div>
            ) : (
              <>
                <div className="surface hidden md:block">
                  <Table scrollLabel="Purchase orders">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Order</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Items</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Next step</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((order) => (
                        <TableRow key={order.id}>
                          <TableCell>
                            {details(order)}
                            <span className="block whitespace-nowrap text-xs text-muted-foreground">
                              {dateText(order.ordered_at)}
                            </span>
                          </TableCell>
                          <TableCell className="font-medium">
                            {order.supplier?.name || NOT_RECORDED}
                          </TableCell>
                          <TableCell>{itemsText(order)}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatCurrency(order.total_amount)}
                          </TableCell>
                          <TableCell>
                            <OrderStatusBadge order={order} />
                          </TableCell>
                          <TableCell>
                            <div className="flex justify-end gap-2">{actions(order)}</div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TableCardList>
                  {rows.map((order) => (
                    <TableCard
                      key={order.id}
                      title={
                        <span className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0 break-words">
                            {order.supplier?.name || NOT_RECORDED}
                          </span>
                          <OrderStatusBadge order={order} />
                        </span>
                      }
                      fields={[
                        { label: 'Order', value: details(order) },
                        { label: 'Date', value: dateText(order.ordered_at) },
                        { label: 'Items', value: itemsText(order) },
                        { label: 'Total', value: formatCurrency(order.total_amount) },
                      ]}
                      actions={actions(order)}
                    />
                  ))}
                </TableCardList>
                {rows.length - open.length >= FINISHED_ORDERS_SHOWN && (
                  <p className="text-sm text-muted-foreground">
                    Every open order is shown, and the last {FINISHED_ORDERS_SHOWN} finished ones.
                  </p>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="suppliers" className="space-y-4">
            <div className="relative max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search suppliers"
                placeholder="Supplier or contact name"
                className="pl-9"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
              />
            </div>

            {suppliers.isError ? (
              <DataError resource="suppliers" onRetry={() => void suppliers.refetch()} />
            ) : suppliers.isLoading ? (
              <div role="status" aria-label="Loading suppliers">
                <SkeletonTable rows={6} columns={4} />
              </div>
            ) : !found?.length ? (
              <div className="surface">
                {searchTerm ? (
                  <EmptyState
                    icon={Search}
                    title="No suppliers match"
                    description={`Nothing found for "${searchTerm}".`}
                    action={
                      <Button variant="outline" onClick={() => setSearchTerm('')}>
                        Clear search
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Building2}
                    title="No suppliers yet"
                    description="Add a supplier to order from."
                  />
                )}
              </div>
            ) : (
              <ul className="surface divide-y text-sm">
                {found.map((one) => (
                  <li
                    key={one.id}
                    className="flex flex-wrap items-start gap-x-6 gap-y-2 p-4 [&>div]:min-w-0 [&>div]:flex-1 [&>div]:basis-52 [&>div]:break-words"
                  >
                    <div>
                      <p className="font-medium">{one.name}</p>
                      <p className="text-muted-foreground">{one.address}</p>
                    </div>
                    <div>
                      <p>{one.contact_person || 'No contact recorded'}</p>
                      {one.phone && (
                        <a
                          href={`tel:${one.phone.replace(/[^\d+]/g, '')}`}
                          className="text-primary hover:underline"
                        >
                          {formatPhone(one.phone)}
                        </a>
                      )}
                    </div>
                    <div>
                      {one.email && (
                        <a href={`mailto:${one.email}`} className="text-primary hover:underline">
                          {one.email}
                        </a>
                      )}
                      <p className="text-muted-foreground">
                        Payment terms: {one.payment_terms || 'not recorded'}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setSupplier(one)}>
                      Edit<span className="sr-only"> {one.name}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <SupplierDialog supplier={supplier} onClose={() => setSupplier(null)} />
      <OrderDetailsDialog
        order={orders.data?.find(({ id }) => id === openId) ?? null}
        onClose={() => setOpenId(null)}
      />
      <ReceiveDialog order={receiving} onClose={() => setReceiving(null)} />
      {stock.products && orders.data && (
        <OrderDialog
          open={isOrdering}
          onOpenChange={setIsOrdering}
          products={stock.products}
          history={orderHistory(orders.data, stock.products)}
        />
      )}
    </DashboardLayout>
  );
}
