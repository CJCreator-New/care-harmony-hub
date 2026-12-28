import { useState } from 'react';
import { toast } from 'sonner';

import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSave } from '@/hooks/useStock';

import { Field } from './Field';
import { PackFields } from './PackFields';
import { SaveProblem } from './SaveProblem';
import {
  EMPTY_PACK,
  medicineName,
  productKey,
  readPack,
  wholeNumber,
  type StockProduct,
} from './stock';
import { addItem, editItem, takeOffList, type ItemFields } from './stockChanges';

const CATEGORIES = [
  'Antibiotic',
  'Analgesic',
  'Antihypertensive',
  'Antidiabetic',
  'Antihistamine',
  'Vitamin or supplement',
  'Consumable',
  'Other',
];
const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Cream', 'Drops', 'Inhaler', 'Other'];
const UNITS = ['tablets', 'capsules', 'bottles', 'vials', 'tubes', 'ml', 'units'];

/** What the list offers, plus the value that this item has already. */
const withCurrent = (options: string[], current: string) =>
  !current || options.some((option) => option.toLowerCase() === current.toLowerCase())
    ? options
    : [current, ...options];

interface ItemDialogProps {
  /** `null` is closed, `'new'` adds an item, a product changes that one. */
  item: StockProduct | 'new' | null;
  /** The whole list, to find an item that is there already. */
  products: readonly StockProduct[];
  onClose: () => void;
}

/** Adds an item to the stock list, or changes one with all its batches. */
export function ItemDialog({ item, products, onClose }: ItemDialogProps) {
  return (
    <Dialog open={!!item} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {item && (
          <ItemForm product={item === 'new' ? null : item} products={products} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

type TextField =
  'name' | 'generic_name' | 'category' | 'form' | 'strength' | 'unit' | 'manufacturer';

function ItemForm({
  product,
  products,
  onClose,
}: {
  product: StockProduct | null;
  products: readonly StockProduct[];
  onClose: () => void;
}) {
  const current = product?.batches[0];
  const [text, setText] = useState<Record<TextField, string>>({
    name: current?.name ?? '',
    generic_name: current?.generic_name ?? '',
    category: current?.category ?? '',
    form: current?.form ?? '',
    strength: current?.strength ?? '',
    unit: current?.unit ?? 'tablets',
    manufacturer: current?.manufacturer ?? '',
  });
  const [minimum, setMinimum] = useState(product ? String(product.minimum) : '');
  const [price, setPrice] = useState(current?.unit_price?.toString() ?? '');
  const [quantity, setQuantity] = useState('');
  const [pack, setPack] = useState(EMPTY_PACK);
  const [isChecked, setIsChecked] = useState(false);

  const adding = useSave(addItem);
  const editing = useSave(editItem);
  const removing = useSave(takeOffList);
  const problem = adding.problem ?? editing.problem;

  const set = (field: TextField) => (value: string) =>
    setText((previous) => ({ ...previous, [field]: value }));

  const key = productKey({ name: text.name, strength: text.strength, form: text.form });
  const twin = products.find((one) => one.key === key && one.key !== product?.key);
  const nameProblem = !text.name.trim()
    ? 'Enter the name'
    : twin
      ? `${medicineName(twin.batches[0])} is on the list already. Use Change stock there.`
      : undefined;
  const minimumProblem = wholeNumber(minimum) === null ? 'Enter a whole number' : undefined;
  const priceProblem =
    price.trim() && !/^\d+(\.\d{1,2})?$/.test(price.trim())
      ? 'Enter an amount such as 2.50'
      : undefined;
  const opening = wholeNumber(quantity || '0');
  const quantityProblem = opening === null ? 'Enter a whole number' : undefined;
  const label = opening ? readPack(pack) : { batch: null, expiry: null, problems: {} };
  const isReady =
    !nameProblem &&
    !minimumProblem &&
    !priceProblem &&
    !quantityProblem &&
    Object.keys(label.problems).length === 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    if (!isReady) return;
    const orNull = (value: string) => value.trim() || null;
    const fields: ItemFields = {
      name: text.name.trim(),
      generic_name: orNull(text.generic_name),
      category: orNull(text.category),
      form: orNull(text.form),
      strength: orNull(text.strength),
      unit: orNull(text.unit),
      manufacturer: orNull(text.manufacturer),
      minimum_stock: wholeNumber(minimum) ?? 0,
      unit_price: price.trim() ? Number(price) : null,
    };
    const saved = product
      ? await editing.run(product, fields)
      : await adding.run(fields, {
          quantity: opening ?? 0,
          batch: label.batch,
          expiry: label.expiry,
        });
    if (!saved) return;
    toast.success(
      `${medicineName({ name: fields.name, strength: fields.strength ?? null })} saved`
    );
    if (!saved.isLogged)
      toast.warning('Saved, but the activity log entry was not. Tell your administrator.');
    onClose();
  };

  const remove = async () => {
    const saved = product && (await removing.run(product));
    if (!saved) {
      toast.error('Not taken off the list. Check that no stock is left and try again.');
      throw new Error('not saved');
    }
    toast.success(`${medicineName(product.batches[0])} is off the stock list`);
    onClose();
  };

  const input = (
    field: 'name' | 'generic_name' | 'strength' | 'manufacturer',
    fieldLabel: string,
    error?: string
  ) => (
    <Field id={`item-${field}`} label={fieldLabel} error={error}>
      <Input
        id={`item-${field}`}
        autoComplete="off"
        value={text[field]}
        onChange={(event) => set(field)(event.target.value)}
        aria-required={field === 'name' || undefined}
        aria-invalid={!!error}
        aria-describedby={error && `item-${field}-error`}
        placeholder={field === 'strength' ? '500 mg' : undefined}
      />
    </Field>
  );
  const choice = (field: 'category' | 'form' | 'unit', fieldLabel: string, options: string[]) => {
    const all = withCurrent(options, text[field]);
    return (
      <Field id={`item-${field}`} label={fieldLabel}>
        <Select
          value={all.find((option) => option.toLowerCase() === text[field].toLowerCase()) ?? ''}
          onValueChange={set(field)}
        >
          <SelectTrigger id={`item-${field}`}>
            <SelectValue placeholder="Choose" />
          </SelectTrigger>
          <SelectContent>
            {all.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{product ? 'Edit item' : 'Add item'}</DialogTitle>
        <DialogDescription>
          {product
            ? 'The change counts for every batch of this item.'
            : 'The name and when to order more are required.'}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        {input('name', 'Name *', isChecked ? nameProblem : twin && nameProblem)}
        {input('strength', 'Strength')}
        {choice('form', 'Form', FORMS)}
        {choice('unit', 'Counted in', UNITS)}
        <Field
          id="item-minimum"
          label="Order more when stock falls to *"
          error={isChecked ? minimumProblem : undefined}
        >
          <Input
            id="item-minimum"
            inputMode="numeric"
            autoComplete="off"
            value={minimum}
            onChange={(event) => setMinimum(event.target.value)}
            aria-required
            aria-invalid={isChecked && !!minimumProblem}
            aria-describedby={isChecked && minimumProblem ? 'item-minimum-error' : undefined}
          />
        </Field>
        <Field
          id="item-price"
          label="Price for one (₹)"
          error={isChecked ? priceProblem : undefined}
        >
          <Input
            id="item-price"
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            aria-invalid={isChecked && !!priceProblem}
            aria-describedby={isChecked && priceProblem ? 'item-price-error' : undefined}
          />
        </Field>
        {input('generic_name', 'Generic name')}
        {input('manufacturer', 'Manufacturer')}
        {choice('category', 'Category', CATEGORIES)}
        {!product && (
          <Field
            id="item-quantity"
            label="On the shelf now"
            error={isChecked ? quantityProblem : undefined}
          >
            <Input
              id="item-quantity"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              aria-invalid={isChecked && !!quantityProblem}
              aria-describedby={isChecked && quantityProblem ? 'item-quantity-error' : undefined}
            />
          </Field>
        )}
      </div>
      {!!opening && (
        <PackFields value={pack} onChange={setPack} problems={isChecked ? label.problems : {}} />
      )}

      <SaveProblem problem={problem} />
      <DialogFooter>
        {product && product.usable + product.expired === 0 && (
          <ConfirmDestructiveAction
            trigger={
              <Button type="button" variant="ghost" className="text-destructive sm:mr-auto">
                Take off the list
              </Button>
            }
            title="Take this item off the stock list?"
            description={`${medicineName(product.batches[0])} can then no longer be ordered, prescribed from the list or dispensed from stock.`}
            confirmLabel="Take off the list"
            requireReason={false}
            onConfirm={remove}
          />
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={adding.isPending || editing.isPending}>
          {product ? 'Save changes' : 'Add item'}
        </Button>
      </DialogFooter>
    </form>
  );
}
