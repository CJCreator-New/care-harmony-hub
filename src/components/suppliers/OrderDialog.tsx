import { useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { SaveProblem } from '@/components/inventory/SaveProblem';
import { amount, medicineName, wholeNumber, type StockProduct } from '@/components/inventory/stock';
import { DataStatus } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useSave } from '@/hooks/useStock';
import { useSuppliers, type Supplier } from '@/hooks/useSuppliers';
import { formatCurrency } from '@/lib/currency';

import { lineTotal, placeOrders, stillToOrder, type OrderHistory } from './orders';

const placeAll = async (...args: Parameters<typeof placeOrders>) =>
  ({ ok: true, placed: await placeOrders(...args) }) as const;

interface DraftLine {
  key: string;
  product: StockProduct | null;
  name: string;
  quantity: string;
  price: string;
  supplierId: string;
}

interface OrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: readonly StockProduct[];
  history: OrderHistory;
  /** Starts with everything that is low and not on order yet. */
  isLowStock?: boolean;
}

/** One list for all suppliers. Saving makes one purchase order for each of them. */
export function OrderDialog({ open, onOpenChange, ...form }: OrderDialogProps) {
  const { data: suppliers, isLoading, isError, refetch } = useSuppliers();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{form.isLowStock ? 'Order low stock' : 'New order'}</DialogTitle>
          <DialogDescription>
            Each supplier gets an order of their own. The app does not send it: you copy it and send
            it yourself.
          </DialogDescription>
        </DialogHeader>
        <DataStatus
          isLoading={isLoading}
          isError={isError}
          resource="the suppliers"
          onRetry={() => void refetch()}
          loadingClassName="h-64"
        >
          <OrderForm {...form} suppliers={suppliers ?? []} onClose={() => onOpenChange(false)} />
        </DataStatus>
      </DialogContent>
    </Dialog>
  );
}

function OrderForm({
  products,
  history,
  isLowStock,
  suppliers,
  onClose,
}: Omit<OrderDialogProps, 'open' | 'onOpenChange'> & {
  suppliers: readonly Supplier[];
  onClose: () => void;
}) {
  const lineFor = (product: StockProduct, quantity: number, fallback = ''): DraftLine => {
    const last = history.lastOrder.get(product.key);
    return {
      key: product.key,
      product,
      name: medicineName(product.batches[0]),
      quantity: quantity ? String(quantity) : '',
      price: (last?.unitPrice || product.batches[0].unit_price)?.toString() ?? '',
      supplierId: suppliers.find(({ id }) => id === last?.supplierId)?.id ?? fallback,
    };
  };
  const onlySupplier = suppliers.length === 1 ? suppliers[0].id : '';
  const nameOf = (supplierId: string) =>
    suppliers.find(({ id }) => id === supplierId)?.name ?? 'No supplier';

  const [lines, setLines] = useState<DraftLine[]>(() =>
    isLowStock
      ? products
          .filter((product) => stillToOrder(product, history) > 0)
          .map((product) => lineFor(product, stillToOrder(product, history), onlySupplier))
          .sort((a, b) => nameOf(a.supplierId).localeCompare(nameOf(b.supplierId)))
      : []
  );
  const [typed, setTyped] = useState('');
  const [notes, setNotes] = useState('');
  const [expectedOn, setExpectedOn] = useState('');
  const [isChecked, setIsChecked] = useState(false);
  const [refused, setRefused] = useState<string>();
  const { run, isPending, problem } = useSave(placeAll);

  const change = (key: string, patch: Partial<DraftLine>) =>
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const add = (line: DraftLine) => {
    setRefused(undefined);
    setLines((now) => [...now, line]);
  };
  const lastSupplier = lines.at(-1)?.supplierId || onlySupplier;
  const addTyped = () => {
    if (!typed.trim()) return;
    add({
      key: `typed-${Date.now()}`,
      product: null,
      name: typed.trim(),
      quantity: '',
      price: '',
      supplierId: lastSupplier,
    });
    setTyped('');
  };

  const problemsOf = (line: DraftLine) => ({
    quantity: wholeNumber(line.quantity) ? undefined : 'Enter 1 or more',
    price: /^\d*(\.\d{1,2})?$/.test(line.price.trim()) ? undefined : 'Not an amount',
    supplier: line.supplierId ? undefined : 'Choose a supplier',
  });
  const isReady =
    lines.length > 0 && lines.every((line) => Object.values(problemsOf(line)).every((one) => !one));
  const priced = lines.map((line) => ({
    medicationId: line.product?.batches[0].id ?? null,
    name: line.name,
    quantity: wholeNumber(line.quantity) ?? 0,
    unitPrice: Number(line.price) || 0,
    supplierId: line.supplierId,
  }));
  const total = priced.reduce((sum, line) => sum + lineTotal(line), 0);
  const orderCount = new Set(lines.map((line) => line.supplierId).filter(Boolean)).size;
  const withoutSupplier = lines.filter((line) => !line.supplierId);
  const supplierOptions = suppliers.map((supplier) => ({
    value: supplier.id,
    label: supplier.name,
    detail: supplier.contact_person ?? undefined,
  }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!isReady) return;
    const saved = await run(priced, { notes, expectedOn: expectedOn || null });
    if (!saved) return;
    const done = saved.placed.filter(({ number }) => number);
    const failed = saved.placed.filter(({ number }) => !number);
    if (done.length > 0)
      toast.success(
        done.map(({ number, supplierId }) => `${number} for ${nameOf(supplierId)}`).join(', ') +
          ' saved. Copy and send it from Suppliers.'
      );
    if (failed.length === 0) return onClose();
    // The orders that were saved leave the list, so that a second try does not order them twice.
    setLines((now) =>
      now.filter((line) => failed.some((one) => one.supplierId === line.supplierId))
    );
    setRefused(
      `the order for ${failed.map(({ supplierId }) => nameOf(supplierId)).join(' and ')} was not accepted`
    );
  };

  if (suppliers.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        There is no supplier yet. Add one on the Suppliers page first.
      </p>
    );

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {withoutSupplier.length > 1 && (
        <Field
          id="order-supplier-all"
          label={`Supplier for the ${withoutSupplier.length} items without one`}
        >
          <Combobox
            id="order-supplier-all"
            value=""
            onValueChange={(supplierId) =>
              setLines((now) =>
                now.map((line) => (line.supplierId ? line : { ...line, supplierId }))
              )
            }
            options={supplierOptions}
            placeholder="Choose a supplier"
            searchPlaceholder="Supplier name"
          />
        </Field>
      )}

      {lines.length > 0 && (
        <ul aria-label="Items to order" className="divide-y rounded-lg border">
          {lines.map((line) => {
            const problems: Partial<ReturnType<typeof problemsOf>> = isChecked
              ? problemsOf(line)
              : {};
            const id = `order-${line.key.replace(/[^a-z0-9]+/g, '-')}`;
            const unit = line.product?.batches[0].unit;
            const forItem = <span className="sr-only">, {line.name}</span>;
            return (
              <li key={line.key} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 text-sm">
                    <p className="break-words font-medium">{line.name}</p>
                    <p className="text-muted-foreground">
                      {line.product
                        ? `${amount(line.product.usable, unit)} in stock, order at ${line.product.minimum.toLocaleString('en-IN')}`
                        : 'Not on the stock list'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="-mr-2 -mt-2"
                    aria-label={`Do not order ${line.name}`}
                    onClick={() => setLines((now) => now.filter(({ key }) => key !== line.key))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-[7rem_7rem_1fr]">
                  <Field
                    id={`${id}-quantity`}
                    label={<>Order{forItem}</>}
                    error={problems.quantity}
                  >
                    <Input
                      id={`${id}-quantity`}
                      inputMode="numeric"
                      autoComplete="off"
                      value={line.quantity}
                      onChange={(event) => change(line.key, { quantity: event.target.value })}
                      aria-invalid={!!problems.quantity}
                      aria-describedby={problems.quantity && `${id}-quantity-error`}
                    />
                  </Field>
                  <Field
                    id={`${id}-price`}
                    label={<>Price for one (₹){forItem}</>}
                    error={problems.price}
                  >
                    <Input
                      id={`${id}-price`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={line.price}
                      onChange={(event) => change(line.key, { price: event.target.value })}
                      aria-invalid={!!problems.price}
                      aria-describedby={problems.price && `${id}-price-error`}
                    />
                  </Field>
                  <Field
                    id={`${id}-supplier`}
                    label={<>Supplier{forItem}</>}
                    error={problems.supplier}
                    className="col-span-2 sm:col-span-1"
                  >
                    <Combobox
                      id={`${id}-supplier`}
                      value={line.supplierId}
                      onValueChange={(supplierId) => change(line.key, { supplierId })}
                      options={supplierOptions}
                      placeholder="Choose a supplier"
                      searchPlaceholder="Supplier name"
                      aria-invalid={!!problems.supplier}
                      aria-describedby={problems.supplier && `${id}-supplier-error`}
                    />
                  </Field>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {isChecked && lines.length === 0 && (
        <p role="alert" className="text-sm text-destructive">
          Add at least one item
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="order-add" label="Add an item from the stock list">
          <Combobox
            id="order-add"
            value=""
            onValueChange={(key) => {
              const product = products.find((one) => one.key === key);
              if (product) add(lineFor(product, stillToOrder(product, history), lastSupplier));
            }}
            options={products
              .filter((product) => !lines.some(({ key }) => key === product.key))
              .map((product) => ({
                value: product.key,
                label: medicineName(product.batches[0]),
                detail: `${amount(product.usable, product.batches[0].unit)} in stock`,
              }))}
            placeholder="Choose an item"
            searchPlaceholder="Item name"
          />
        </Field>
        <Field id="order-typed" label="Or something else">
          <div className="flex gap-2">
            <Input
              id="order-typed"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addTyped();
              }}
            />
            <Button type="button" variant="outline" onClick={addTyped} disabled={!typed.trim()}>
              Add
            </Button>
          </div>
        </Field>
        <Field id="order-expected" label="Needed by (optional)">
          <Input
            id="order-expected"
            type="date"
            value={expectedOn}
            onChange={(event) => setExpectedOn(event.target.value)}
          />
        </Field>
        <Field id="order-notes" label="Note for the supplier (optional)">
          <Textarea
            id="order-notes"
            rows={1}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </div>

      <p className="text-sm" aria-live="polite">
        {lines.length > 0 && (
          <>
            {orderCount} {orderCount === 1 ? 'order' : 'orders'}, {lines.length}{' '}
            {lines.length === 1 ? 'item' : 'items'}, total{' '}
            <span className="font-semibold tabular-nums">{formatCurrency(total)}</span>
          </>
        )}
      </p>
      <SaveProblem problem={problem ?? refused} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending}>
          {orderCount > 1 ? `Save ${orderCount} orders` : 'Save order'}
        </Button>
      </DialogFooter>
    </form>
  );
}
