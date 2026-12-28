import { useState } from 'react';
import { format } from 'date-fns';
import { Building2, Package, Plus, Search } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { Field } from '@/components/inventory/Field';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { CreatePurchaseOrderModal } from '@/components/suppliers/CreatePurchaseOrderModal';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { PhoneInput } from '@/components/ui/phone-input';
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
import { Textarea } from '@/components/ui/textarea';
import {
  useSuppliers,
  useCreateSupplier,
  usePurchaseOrders,
  useUpdatePurchaseOrderStatus,
  type PurchaseOrder,
} from '@/hooks/useSuppliers';
import { formatCurrency } from '@/lib/currency';
import { formatPhone } from '@/lib/format/phone';

const ORDER_STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Pending', variant: 'warning' },
  ordered: { label: 'Ordered', variant: 'info' },
  shipped: { label: 'Shipped', variant: 'info' },
  received: { label: 'Received', variant: 'success' },
};

const NEXT_STEP: Record<string, { label: string; status: string }> = {
  pending: { label: 'Mark ordered', status: 'ordered' },
  ordered: { label: 'Mark shipped', status: 'shipped' },
  shipped: { label: 'Mark received', status: 'received' },
};

const EMPTY_SUPPLIER = {
  name: '',
  contact_person: '',
  email: '',
  phone: '',
  address: '',
  payment_terms: '',
  notes: '',
};

const NOT_RECORDED = 'Not recorded';

export default function SuppliersPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
  const [isCreateOrderOpen, setIsCreateOrderOpen] = useState(false);
  const [newSupplier, setNewSupplier] = useState(EMPTY_SUPPLIER);
  const set = (field: keyof typeof EMPTY_SUPPLIER, value: string) =>
    setNewSupplier((prev) => ({ ...prev, [field]: value }));

  const [nameError, setNameError] = useState<string>();

  const {
    data: suppliers,
    isLoading: suppliersLoading,
    isError: suppliersError,
    refetch: refetchSuppliers,
  } = useSuppliers();
  const {
    data: orders,
    isLoading: ordersLoading,
    isError: ordersError,
    refetch: refetchOrders,
  } = usePurchaseOrders();
  const createSupplier = useCreateSupplier();
  const updateOrderStatus = useUpdatePurchaseOrderStatus();

  const filteredSuppliers = suppliers?.filter(
    (s) =>
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.contact_person?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleAddSupplier = () => {
    if (!newSupplier.name) {
      setNameError('Enter the company name');
      return;
    }
    createSupplier.mutate(newSupplier, {
      onSuccess: () => {
        setIsAddSupplierOpen(false);
        setNewSupplier(EMPTY_SUPPLIER);
      },
    });
  };

  const handleStatusUpdate = (orderId: string, newStatus: string) => {
    updateOrderStatus.mutate({ id: orderId, status: newStatus });
  };

  const pendingOrders = orders?.filter((o) => o.status === 'pending').length ?? 0;
  // Received orders need nobody, so they go last. The rest keep the order they arrived in.
  const orderRows = [...(orders ?? [])].sort(
    (a, b) => Number(a.status === 'received') - Number(b.status === 'received')
  );

  const nextStep = (order: PurchaseOrder) => {
    const step = NEXT_STEP[order.status];
    if (!step) return null;
    return (
      <Button
        size="sm"
        variant="outline"
        onClick={() => handleStatusUpdate(order.id, step.status)}
        disabled={updateOrderStatus.isPending}
      >
        {step.label}
        <span className="sr-only">: order {order.order_number}</span>
      </Button>
    );
  };
  const statusBadge = (order: PurchaseOrder) => {
    const status = ORDER_STATUS[order.status];
    return <Badge variant={status?.variant ?? 'secondary'}>{status?.label ?? order.status}</Badge>;
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Suppliers"
          description={
            ordersError || suppliersError
              ? 'Counts unavailable'
              : orders && suppliers
                ? `${pendingOrders} pending of ${orders.length} purchase orders, ${suppliers.length} suppliers`
                : 'Counting orders'
          }
          actions={
            <>
              <Button variant="outline" onClick={() => setIsAddSupplierOpen(true)}>
                Add supplier
              </Button>
              <Button onClick={() => setIsCreateOrderOpen(true)}>
                <Plus aria-hidden="true" />
                Create order
              </Button>
            </>
          }
        />

        <Tabs defaultValue="orders">
          <TabsList>
            <TabsTrigger value="orders">Purchase orders</TabsTrigger>
            <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
          </TabsList>

          <TabsContent value="orders">
            {ordersError ? (
              <DataError resource="purchase orders" onRetry={() => refetchOrders()} />
            ) : ordersLoading ? (
              <div role="status" aria-label="Loading purchase orders">
                <SkeletonTable rows={6} columns={5} />
              </div>
            ) : orderRows.length === 0 ? (
              <div className="surface">
                <EmptyState
                  icon={Package}
                  title="No purchase orders"
                  description="Orders you create show here until they are received."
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
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Next step</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orderRows.map((order) => (
                        <TableRow key={order.id}>
                          <TableCell className="identifier">{order.order_number}</TableCell>
                          <TableCell className="font-medium">
                            {order.supplier?.name || NOT_RECORDED}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {format(new Date(order.ordered_at), 'd MMM yyyy')}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatCurrency(order.total_amount ?? 0)}
                          </TableCell>
                          <TableCell>{statusBadge(order)}</TableCell>
                          <TableCell className="text-right">{nextStep(order)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TableCardList>
                  {orderRows.map((order) => (
                    <TableCard
                      key={order.id}
                      title={
                        <span className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0 break-words">
                            {order.supplier?.name || NOT_RECORDED}
                          </span>
                          {statusBadge(order)}
                        </span>
                      }
                      fields={[
                        {
                          label: 'Order',
                          value: <span className="identifier">{order.order_number}</span>,
                        },
                        { label: 'Total', value: formatCurrency(order.total_amount ?? 0) },
                        { label: 'Date', value: format(new Date(order.ordered_at), 'd MMM yyyy') },
                      ]}
                      actions={nextStep(order)}
                    />
                  ))}
                </TableCardList>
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
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            {suppliersError ? (
              <DataError resource="suppliers" onRetry={() => refetchSuppliers()} />
            ) : suppliersLoading ? (
              <div role="status" aria-label="Loading suppliers">
                <SkeletonTable rows={6} columns={4} />
              </div>
            ) : !filteredSuppliers?.length ? (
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
                    description="Add a supplier to create purchase orders."
                  />
                )}
              </div>
            ) : (
              <ul className="surface divide-y text-sm">
                {filteredSuppliers.map((supplier) => (
                  <li
                    key={supplier.id}
                    className="flex flex-wrap items-start gap-x-6 gap-y-2 p-4 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-52 [&>*]:break-words"
                  >
                    <div>
                      <p className="font-medium">{supplier.name}</p>
                      <p className="text-muted-foreground">{supplier.address}</p>
                    </div>
                    <div>
                      <p>{supplier.contact_person || 'No contact recorded'}</p>
                      {supplier.phone && (
                        <a
                          href={`tel:${supplier.phone.replace(/[^\d+]/g, '')}`}
                          className="text-primary hover:underline"
                        >
                          {formatPhone(supplier.phone)}
                        </a>
                      )}
                    </div>
                    <div>
                      {supplier.email && (
                        <a
                          href={`mailto:${supplier.email}`}
                          className="text-primary hover:underline"
                        >
                          {supplier.email}
                        </a>
                      )}
                      <p className="text-muted-foreground">
                        Payment terms: {supplier.payment_terms || 'not recorded'}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={isAddSupplierOpen} onOpenChange={setIsAddSupplierOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add supplier</DialogTitle>
            <DialogDescription>Only the company name is required.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="supplier-name"
              label="Company name *"
              error={nameError}
              className="sm:col-span-2"
            >
              <Input
                id="supplier-name"
                autoComplete="organization"
                value={newSupplier.name}
                onChange={(e) => {
                  set('name', e.target.value);
                  setNameError(undefined);
                }}
                aria-required
                aria-invalid={!!nameError}
                aria-describedby={nameError ? 'supplier-name-error' : undefined}
              />
            </Field>
            <Field id="supplier-contact" label="Contact person" className="sm:col-span-2">
              <Input
                id="supplier-contact"
                value={newSupplier.contact_person}
                onChange={(e) => set('contact_person', e.target.value)}
              />
            </Field>
            <Field id="supplier-email" label="Email">
              <Input
                id="supplier-email"
                type="email"
                inputMode="email"
                value={newSupplier.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="orders@example.com"
              />
            </Field>
            <Field id="supplier-phone" label="Phone">
              <PhoneInput
                id="supplier-phone"
                value={newSupplier.phone}
                onChange={(value) => set('phone', value)}
                placeholder="+91 98400 12345"
              />
            </Field>
            <Field id="supplier-address" label="Address" className="sm:col-span-2">
              <Textarea
                id="supplier-address"
                value={newSupplier.address}
                onChange={(e) => set('address', e.target.value)}
                rows={2}
              />
            </Field>
            <Field id="supplier-terms" label="Payment terms" className="sm:col-span-2">
              <Input
                id="supplier-terms"
                value={newSupplier.payment_terms}
                onChange={(e) => set('payment_terms', e.target.value)}
                placeholder="e.g., Net 30"
              />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddSupplierOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAddSupplier} loading={createSupplier.isPending}>
              Add supplier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CreatePurchaseOrderModal open={isCreateOrderOpen} onOpenChange={setIsCreateOrderOpen} />
    </DashboardLayout>
  );
}
