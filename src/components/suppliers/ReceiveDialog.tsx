import { useState } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';

import { DataStatus } from '@/components/common/DataStatus';
import { Field } from '@/components/inventory/Field';
import { PackFields } from '@/components/inventory/PackFields';
import { SaveProblem } from '@/components/inventory/SaveProblem';
import {
  EMPTY_PACK,
  dateText,
  medicineName,
  readPack,
  wholeNumber,
  type PackText,
  type StockProduct,
} from '@/components/inventory/stock';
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
import { useSave, useStock } from '@/hooks/useStock';

import {
  receiveDelivery,
  remaining,
  stockItemFor,
  type ArrivedLine,
  type DeliveryResult,
  type PurchaseOrder,
} from './orders';

const NOT_KEPT = 'not-kept';

interface ReceiveDialogProps {
  /** The order that came, or `null` when the dialog is closed. */
  order: PurchaseOrder | null;
  onClose: () => void;
}

/** A delivery on an order, whole or in part, with what is printed on the packs. */
export function ReceiveDialog({ order, onClose }: ReceiveDialogProps) {
  const { products, isLoading, isError, refetch } = useStock();
  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Receive delivery</DialogTitle>
          <DialogDescription>
            {order?.order_number}
            {order?.supplier && ` from ${order.supplier.name}`}
          </DialogDescription>
        </DialogHeader>
        <DataStatus
          isLoading={isLoading}
          isError={isError}
          resource="the stock list"
          onRetry={() => void refetch()}
          loadingClassName="h-64"
        >
          {order && products && <ReceiveForm order={order} products={products} onClose={onClose} />}
        </DataStatus>
      </DialogContent>
    </Dialog>
  );
}

interface PackDraft {
  quantity: string;
  pack: PackText;
}
interface LineDraft {
  packs: PackDraft[];
  /** Key of the product, `NOT_KEPT`, or empty while nobody has chosen. */
  stockKey: string;
}

function ReceiveForm({
  order: shown,
  products,
  onClose,
}: {
  order: PurchaseOrder;
  products: readonly StockProduct[];
  onClose: () => void;
}) {
  // The list behind the dialog reloads while it saves. What was on screen decides what is new.
  const [order] = useState(shown);
  const items = order.items.filter((item) => remaining(item) > 0);
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>(() =>
    Object.fromEntries(
      items.map((item) => {
        const stockItem = stockItemFor(item, products);
        const product = products.find(({ batches }) => batches.some((one) => one === stockItem));
        return [
          item.id,
          {
            packs: [{ quantity: String(remaining(item)), pack: EMPTY_PACK }],
            stockKey: product?.key ?? '',
          },
        ];
      })
    )
  );
  const [isChecked, setIsChecked] = useState(false);
  const [result, setResult] = useState<DeliveryResult>();
  const { run, isPending, problem } = useSave(receiveDelivery);

  const setDraft = (itemId: string, patch: Partial<LineDraft>) =>
    setDrafts((now) => ({ ...now, [itemId]: { ...now[itemId], ...patch } }));
  const setPack = (itemId: string, index: number, patch: Partial<PackDraft>) =>
    setDraft(itemId, {
      packs: drafts[itemId].packs.map((one, at) => (at === index ? { ...one, ...patch } : one)),
    });

  const isEmpty = ({ quantity }: PackDraft) => !quantity.trim() || Number(quantity) === 0;
  const check = (draft: LineDraft, { quantity, pack }: PackDraft) => {
    const isKept = draft.stockKey !== NOT_KEPT;
    const label = isKept ? readPack(pack) : { batch: null, expiry: null, problems: {} };
    return {
      label,
      quantity: wholeNumber(quantity) === null ? 'Enter a whole number' : undefined,
      stock: draft.stockKey ? undefined : 'Choose one, or "Not kept in stock"',
    };
  };
  const came = items.flatMap((item) =>
    drafts[item.id].packs
      .filter((pack) => !isEmpty(pack))
      .map((pack) => ({ item, pack, ...check(drafts[item.id], pack) }))
  );
  const isReady =
    came.length > 0 &&
    came.every(
      ({ label, quantity, stock }) =>
        !quantity && !stock && Object.keys(label.problems).length === 0
    );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!isReady) return;
    const lines = came.map(({ item, pack, label }): ArrivedLine => ({
      item,
      quantity: wholeNumber(pack.quantity) ?? 0,
      batch: label.batch,
      expiry: label.expiry,
      stockItem: products.find(({ key }) => key === drafts[item.id].stockKey)?.batches[0] ?? null,
    }));
    const saved = await run(order, lines);
    if (saved) setResult(saved);
  };

  if (result) return <DeliverySummary result={result} arrived={came} onClose={onClose} />;

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Leave the number empty for what did not come. The order stays open for the rest.
      </p>
      <ul aria-label="Items on this order" className="divide-y rounded-lg border">
        {items.map((item) => {
          const draft = drafts[item.id];
          const here = item.received_quantity ?? 0;
          const isLinked = !!stockItemFor(item, products);
          const isKept = draft.stockKey !== NOT_KEPT;
          const arrivedNow = draft.packs.reduce(
            (sum, pack) => sum + (wholeNumber(pack.quantity) ?? 0),
            0
          );
          const extra = arrivedNow - remaining(item);
          return (
            <li key={item.id} className="space-y-3 p-4">
              <div className="text-sm">
                <p className="break-words font-medium">{item.item_name}</p>
                <p className="text-muted-foreground">
                  {item.quantity.toLocaleString('en-IN')} ordered
                  {here > 0 && `, ${here.toLocaleString('en-IN')} came earlier`}
                  {extra > 0 && `. This is ${extra.toLocaleString('en-IN')} more than ordered.`}
                </p>
              </div>
              {!isLinked && (
                <Field
                  id={`stock-${item.id}`}
                  label={
                    <>
                      Goes to<span className="sr-only">, {item.item_name}</span>
                    </>
                  }
                  error={
                    isChecked && !draft.stockKey ? check(draft, draft.packs[0]).stock : undefined
                  }
                >
                  <Combobox
                    id={`stock-${item.id}`}
                    value={draft.stockKey}
                    onValueChange={(stockKey) => setDraft(item.id, { stockKey })}
                    options={[
                      { value: NOT_KEPT, label: 'Not kept in stock' },
                      ...products.map((product) => ({
                        value: product.key,
                        label: medicineName(product.batches[0]),
                        detail: product.batches[0].form ?? undefined,
                      })),
                    ]}
                    placeholder="Choose the stock item"
                    searchPlaceholder="Item name"
                    aria-invalid={isChecked && !draft.stockKey}
                    aria-describedby={
                      isChecked && !draft.stockKey ? `stock-${item.id}-error` : undefined
                    }
                  />
                </Field>
              )}
              {draft.packs.map((pack, index) => {
                const problems = isChecked && !isEmpty(pack) ? check(draft, pack) : null;
                const id = `came-${item.id}-${index}`;
                return (
                  <div key={index} className="grid items-start gap-4 sm:grid-cols-[7rem_1fr]">
                    <Field
                      id={id}
                      label={
                        <>
                          Came now<span className="sr-only">, {item.item_name}</span>
                        </>
                      }
                      error={problems?.quantity}
                    >
                      <Input
                        id={id}
                        inputMode="numeric"
                        autoComplete="off"
                        value={pack.quantity}
                        onChange={(event) =>
                          setPack(item.id, index, { quantity: event.target.value })
                        }
                        aria-invalid={!!problems?.quantity}
                        aria-describedby={problems?.quantity && `${id}-error`}
                      />
                    </Field>
                    {isKept && !isEmpty(pack) && (
                      <PackFields
                        value={pack.pack}
                        onChange={(next) => setPack(item.id, index, { pack: next })}
                        problems={problems?.label.problems ?? {}}
                        medicine={item.item_name}
                      />
                    )}
                  </div>
                );
              })}
              {isKept && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-3"
                  onClick={() =>
                    setDraft(item.id, {
                      packs: [...draft.packs, { quantity: '', pack: EMPTY_PACK }],
                    })
                  }
                >
                  Came in another batch too
                  <span className="sr-only">, {item.item_name}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {isChecked && came.length === 0 && (
        <p role="alert" className="text-sm text-destructive">
          Enter how many came for at least one item
        </p>
      )}
      <SaveProblem problem={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending}>
          Add to stock
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeliverySummary({
  result,
  arrived,
  onClose,
}: {
  result: DeliveryResult;
  arrived: readonly { label: { batch: string | null; expiry: string | null } }[];
  onClose: () => void;
}) {
  const isGood = (state: string) => state === 'added' || state === 'recorded';
  return (
    <div className="grid gap-4">
      <ul aria-label="What was saved" className="divide-y rounded-lg border text-sm">
        {result.lines.map((line, index) => {
          const { batch, expiry } = arrived[index].label;
          const Icon = isGood(line.state) ? CircleCheck : CircleAlert;
          return (
            <li key={index} className="flex items-start gap-3 p-4">
              <Icon
                aria-hidden="true"
                className={`mt-0.5 size-4 shrink-0 ${isGood(line.state) ? 'text-success' : 'text-destructive'}`}
              />
              <div className="min-w-0">
                <p className="break-words font-medium">
                  {line.quantity.toLocaleString('en-IN')} × {line.name}
                </p>
                <p className="text-muted-foreground">
                  {line.state === 'added' &&
                    `Added to stock${batch ? `, batch ${batch}` : ''}${
                      expiry ? `, until ${dateText(expiry)}` : ''
                    }. ${line.after?.toLocaleString('en-IN')} in this batch now.`}
                  {line.state === 'recorded' && 'Marked as received. No stock is kept of it.'}
                  {line.state === 'changed' &&
                    'Not added: a colleague received this line in the meantime. Look at the order again.'}
                  {line.state === 'failed' && 'Not added. Receive it again from the order.'}
                  {line.state === 'not_in_stock' &&
                    'The order says that it came, but it is not in stock. Add it on the Inventory page with Change stock, "Received without an order".'}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-sm">
        {result.isComplete
          ? 'The order is complete and closed.'
          : 'The order stays open for what is still missing.'}
        {result.warnings.length > 0 && ` ${result.warnings.join(' ')}`}
      </p>
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}
