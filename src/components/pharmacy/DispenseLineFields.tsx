import { differenceInCalendarDays, format, parseISO } from 'date-fns';

import { Field } from '@/components/inventory/Field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { missingDirections, plainDirections } from '@/lib/clinical/plainDirections';
import { isExpired, type StockItem } from '@/modules/prescription-dispensing';

import { stockLabel, type Line, type LineEdit, type LineField } from './dispenseLines';

export const fieldId = (itemId: string, field: LineField) => `dispense-${itemId}-${field}`;

const stockDetail = (stock: StockItem) =>
  [
    `${stock.current_stock} ${stock.unit ?? ''}`.trim(),
    stock.batch_number && `batch ${stock.batch_number}`,
    stock.expiry_date &&
      `${isExpired(stock) ? 'expired' : 'expires'} ${format(parseISO(stock.expiry_date), 'd MMM yyyy')}`,
  ]
    .filter(Boolean)
    .join(', ');

const EXPIRES_SOON_DAYS = 30;

interface DispenseLineFieldsProps {
  line: Line;
  edit: LineEdit;
  stock: readonly StockItem[];
  showProblems: boolean;
  onChange: (edit: LineEdit) => void;
  onAsk: (question: string) => void;
}

/** One medicine: what the patient must do with it, how many to give, and from which stock. */
export function DispenseLineFields({
  line,
  edit,
  stock,
  showProblems,
  onChange,
  onAsk,
}: DispenseLineFieldsProps) {
  const { item, stock: chosen, problems } = line;
  const name = item.medication_name;
  const id = (field: LineField) => fieldId(item.id, field);
  const error = (field: LineField) => (showProblems ? problems[field] : undefined);
  const control = (field: LineField) => ({
    id: id(field),
    'aria-invalid': !!error(field),
    'aria-describedby': error(field) ? `${id(field)}-error` : undefined,
  });
  const missing = missingDirections(item);
  const isAllGiven = line.given !== null && line.remaining === 0;
  // A choice that cannot be right is said at once, not after pressing Dispense.
  const stockProblem = chosen ? problems.stock : error('stock');
  const daysLeft = chosen?.expiry_date
    ? differenceInCalendarDays(parseISO(chosen.expiry_date), new Date())
    : null;
  const forItem = <span className="sr-only"> of {name}</span>;

  return (
    <li className="space-y-3 py-4">
      <div className="[&_p]:break-words">
        <p className="font-medium">
          {name}
          {item.dosage && !name.toLowerCase().includes(item.dosage.toLowerCase()) && (
            <>
              {' '}
              <span className="identifier font-normal">{item.dosage}</span>
            </>
          )}
        </p>
        <p>{plainDirections(item)}</p>
        {missing && <p className="font-medium text-warning">{missing.split('.')[0]}.</p>}
        <p className="text-muted-foreground">
          {item.quantity == null
            ? 'The doctor wrote no quantity'
            : `${item.quantity} prescribed`}
          {!!line.given && `, ${line.given} given before`}
          {line.given === null && ', some given before'}
        </p>
      </div>

      {isAllGiven ? (
        <p>Given in full.</p>
      ) : (
        <>
          {!edit.isOutside && (
            <Field
              id={id('stock')}
              label={
                <>
                  From stock<span className="sr-only">, {name}</span>
                </>
              }
              error={stockProblem}
            >
              <Combobox
                {...control('stock')}
                aria-invalid={!!stockProblem}
                aria-describedby={stockProblem ? `${id('stock')}-error` : undefined}
                value={chosen?.id ?? ''}
                onValueChange={(stockId) =>
                  // The batch and the number belong to the item that was chosen before.
                  onChange({
                    ...edit,
                    stockId,
                    batch: undefined,
                    quantity: undefined,
                    isConfirmed: false,
                  })
                }
                options={stock.map((one) => ({
                  value: one.id,
                  label: stockLabel(one),
                  detail: stockDetail(one),
                }))}
                placeholder="Not found in stock. Choose it here."
                searchPlaceholder="Medicine name"
              />
              {chosen && (
                <p className="text-sm text-muted-foreground">
                  {stockDetail(chosen)}
                  {daysLeft !== null && daysLeft >= 0 && daysLeft <= EXPIRES_SOON_DAYS && (
                    <span className="font-medium text-warning">
                      {daysLeft === 0 ? ' (last day)' : ` (${daysLeft} days left)`}
                    </span>
                  )}
                </p>
              )}
              {line.doubt === 'dose' && (
                <p className="text-sm font-medium text-warning">
                  The dose is {item.dosage} and the stock is {chosen?.strength}. Tell the patient
                  how many to take, or ask the prescriber.
                </p>
              )}
            </Field>
          )}

          {chosen &&
            (line.doubt === 'name' || (line.doubt === 'substitute' && !problems.stock)) && (
              <div className="space-y-2">
                <div className="flex items-start gap-3">
                  <Checkbox
                    {...control('confirmed')}
                    className="mt-0.5"
                    checked={!!edit.isConfirmed}
                    onCheckedChange={(checked) =>
                      onChange({ ...edit, isConfirmed: checked === true })
                    }
                  />
                  <Label htmlFor={id('confirmed')} className="font-normal">
                    {line.doubt === 'name'
                      ? `${stockLabel(chosen)} is the same medicine and strength as ${name}`
                      : `The prescriber agreed to ${stockLabel(chosen)} instead of ${name}`}
                  </Label>
                </div>
                {error('confirmed') && (
                  <p id={`${id('confirmed')}-error`} className="text-sm text-destructive">
                    {error('confirmed')}
                  </p>
                )}
              </div>
            )}

          {line.substitutes.map((other) => (
            <div key={other.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="min-w-0 flex-1 basis-52">
                Same medicine and strength in stock: {stockLabel(other)}, {other.current_stock}{' '}
                {other.unit}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onAsk(
                    `We do not have enough ${name}. May I give ${stockLabel(other)} instead? It is the same medicine and strength.`
                  )
                }
              >
                Ask prescriber
                <span className="sr-only"> to change to {stockLabel(other)}</span>
              </Button>
            </div>
          ))}

          <div className="grid items-start gap-4 sm:grid-cols-2">
            {line.given === null && (
              <Field
                id={id('givenBefore')}
                label={<>Given at earlier visits{forItem}</>}
                error={error('givenBefore')}
                className="sm:col-span-2"
              >
                <Input
                  {...control('givenBefore')}
                  inputMode="numeric"
                  autoComplete="off"
                  value={edit.givenBefore ?? ''}
                  onChange={(event) =>
                    onChange({ ...edit, givenBefore: event.target.value, quantity: undefined })
                  }
                />
                <p className="text-sm text-muted-foreground">
                  The number was not saved then. Ask the patient or look at the pack.
                </p>
              </Field>
            )}
            <Field
              id={id('quantity')}
              label={<>Quantity to give{forItem}</>}
              error={error('quantity')}
            >
              <Input
                {...control('quantity')}
                inputMode="numeric"
                autoComplete="off"
                value={line.quantity}
                onChange={(event) => onChange({ ...edit, quantity: event.target.value })}
              />
            </Field>
            {edit.isOutside ? (
              <Field
                id={id('supplier')}
                label={
                  <>
                    Supplied by<span className="sr-only">, {name}</span>
                  </>
                }
                error={error('supplier')}
              >
                <Input
                  {...control('supplier')}
                  autoComplete="off"
                  placeholder="Pharmacy or patient, batch number"
                  value={edit.supplier ?? ''}
                  onChange={(event) => onChange({ ...edit, supplier: event.target.value })}
                />
              </Field>
            ) : (
              <Field
                id={id('batch')}
                label={<>Batch on the pack{forItem}</>}
                error={error('batch')}
              >
                <Input
                  {...control('batch')}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono"
                  value={line.batch}
                  onChange={(event) => onChange({ ...edit, batch: event.target.value })}
                />
              </Field>
            )}
          </div>

          <div className="flex items-start gap-3">
            <Checkbox
              id={`dispense-${item.id}-outside`}
              className="mt-0.5"
              checked={!!edit.isOutside}
              onCheckedChange={(checked) =>
                onChange({ ...edit, isOutside: checked === true, quantity: undefined })
              }
            />
            <Label htmlFor={`dispense-${item.id}-outside`} className="font-normal">
              Not from our stock<span className="sr-only">: {name}</span>
            </Label>
          </div>
        </>
      )}
    </li>
  );
}
