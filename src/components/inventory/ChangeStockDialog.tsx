import { useState } from 'react';
import { toast } from 'sonner';

import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { Button } from '@/components/ui/button';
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
import type { Medication } from '@/lib/hooks/pharmacy';

import { Field } from './Field';
import { PackFields } from './PackFields';
import { SaveProblem } from './SaveProblem';
import {
  EMPTY_PACK,
  amount,
  dateText,
  isExpired,
  medicineName,
  readPack,
  wholeNumber,
  type StockProduct,
} from './stock';
import { STOCK_REASONS, adjustStock, type StockReason } from './stockChanges';

const REASONS = (Object.keys(STOCK_REASONS) as StockReason[]).map((value) => ({
  value,
  label: STOCK_REASONS[value].label,
}));

const batchText = (batch: Medication) =>
  [
    amount(batch.current_stock, batch.unit),
    batch.expiry_date &&
      `${isExpired(batch) ? 'out of date since' : 'until'} ${dateText(batch.expiry_date)}`,
  ]
    .filter(Boolean)
    .join(', ');

interface ChangeStockDialogProps {
  /** The product to change, or `null` when the dialog is closed. */
  product: StockProduct | null;
  onClose: () => void;
}

/** A count, a loss or a return: every change that is not a sale or a delivery has a reason. */
export function ChangeStockDialog({ product, onClose }: ChangeStockDialogProps) {
  return (
    <Dialog open={!!product} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {product && <ChangeStockForm product={product} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ChangeStockForm({ product, onClose }: { product: StockProduct; onClose: () => void }) {
  const { batches } = product;
  const [reason, setReason] = useState<StockReason | ''>('');
  const [batchId, setBatchId] = useState(batches[0].id);
  const [quantity, setQuantity] = useState('');
  const [pack, setPack] = useState(EMPTY_PACK);
  const [note, setNote] = useState('');
  const [isChecked, setIsChecked] = useState(false);
  const { run, isPending, problem } = useSave(adjustStock);

  const batch = batches.find(({ id }) => id === batchId) ?? batches[0];
  const change = reason && STOCK_REASONS[reason].change;
  const name = medicineName(batch);

  const pickBatch = (next: Medication, forReason = reason) => {
    setBatchId(next.id);
    if (forReason === 'expired') setQuantity(String(next.current_stock));
    if (forReason === 'relabel')
      setPack({
        batch: next.batch_number ?? '',
        expiry: next.expiry_date?.slice(0, 10) ?? '',
        hasNoExpiry: false,
      });
  };
  const pickReason = (next: StockReason) => {
    setReason(next);
    setIsChecked(false);
    setQuantity('');
    setPack(EMPTY_PACK);
    pickBatch((next === 'expired' && batches.find(isExpired)) || batch, next);
  };

  const units = wholeNumber(quantity);
  const quantityProblem =
    change === 'none' || !change
      ? undefined
      : units === null
        ? 'Enter a whole number'
        : change !== 'set' && units === 0
          ? 'Enter 1 or more'
          : change === 'remove' && units > batch.current_stock
            ? `Only ${amount(batch.current_stock, batch.unit)} in this batch`
            : undefined;
  const needsPack = change === 'add' || change === 'none';
  const label = readPack(pack, change === 'none');
  const packProblems = needsPack ? label.problems : {};
  const isReady = !!reason && !quantityProblem && Object.keys(packProblems).length === 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!isReady) return;
    const saved = await run({ batch, reason, quantity: units ?? 0, note, label });
    if (!saved) return;
    if (reason === 'relabel') toast.success(`Batch of ${name} corrected`);
    else
      toast.success(
        `${name}: ${amount(saved.after, batch.unit)} in this batch now, was ${saved.before.toLocaleString('en-IN')}`
      );
    if (!saved.isLogged)
      toast.warning(
        'The stock was changed, but the reason was not saved. Tell your administrator.'
      );
    onClose();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Change stock</DialogTitle>
        <DialogDescription>
          {name}, {amount(product.usable, batch.unit)} in stock
          {product.expired > 0 && `, ${amount(product.expired, batch.unit)} out of date`}
        </DialogDescription>
      </DialogHeader>

      <div>
        <ChoiceGroup
          label="What happened?"
          value={reason}
          onValueChange={pickReason}
          options={REASONS}
          columns={2}
        />
        {isChecked && !reason && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            Choose what happened
          </p>
        )}
      </div>

      {change && change !== 'add' && batches.length > 1 && (
        <ChoiceGroup
          label="Which batch?"
          value={batch.id}
          onValueChange={(id) => pickBatch(batches.find((one) => one.id === id) ?? batch)}
          options={batches.map((one) => ({
            value: one.id,
            label: one.batch_number ? `Batch ${one.batch_number}` : 'No batch number',
            detail: batchText(one),
          }))}
          columns={2}
        />
      )}

      {change && change !== 'none' && (
        <Field
          id="change-quantity"
          label={change === 'set' ? 'How many are on the shelf now?' : 'How many?'}
          error={isChecked ? quantityProblem : undefined}
        >
          <Input
            id="change-quantity"
            inputMode="numeric"
            autoComplete="off"
            className="max-w-40"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            aria-invalid={isChecked && !!quantityProblem}
            aria-describedby={
              isChecked && quantityProblem ? 'change-quantity-error' : 'change-quantity-hint'
            }
          />
          {!(isChecked && quantityProblem) && (
            <p id="change-quantity-hint" className="text-sm text-muted-foreground">
              {change === 'add'
                ? (batch.unit ?? 'units')
                : `${batch.current_stock.toLocaleString('en-IN')} recorded` +
                  (units === null || quantityProblem
                    ? ''
                    : `, ${amount(change === 'set' ? units : batch.current_stock - units, batch.unit)} after this`)}
            </p>
          )}
        </Field>
      )}
      {needsPack && (
        <PackFields value={pack} onChange={setPack} problems={isChecked ? packProblems : {}} />
      )}

      {change && (
        <Field id="change-note" label="Note (optional)">
          <Textarea
            id="change-note"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      )}

      <SaveProblem problem={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending}>
          Save change
        </Button>
      </DialogFooter>
    </form>
  );
}
