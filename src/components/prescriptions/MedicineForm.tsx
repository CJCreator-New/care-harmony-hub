import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { PrescriptionDraft } from '@/components/consultations/finishVisit';
import { plainDirections } from '@/lib/clinical/plainDirections';
import { useStock } from '@/hooks/useStock';
import { cn } from '@/lib/utils';
import {
  FOOD,
  FREQUENCIES,
  medicineLabel,
  quantityFor,
  tidyDuration,
  usualDoses,
  type MedicineField,
  type StockMedicine,
} from './medicine';

interface MedicineFormProps {
  value: PrescriptionDraft;
  onChange: (value: PrescriptionDraft) => void;
  /** What is still missing, shown at its field once the doctor has tried to go on. */
  errors?: Partial<Record<MedicineField, string>>;
  /** The safety check found something about the medicine being typed. */
  hasSafetyIssue?: boolean;
}

/** One medicine: what, how much, how often, how long. The quantity follows from the rest. */
export function MedicineForm({
  value,
  onChange,
  errors = {},
  hasSafetyIssue = false,
}: MedicineFormProps) {
  const { products } = useStock();
  // One entry for each medicine, not for each batch, with the units that are still in date.
  const stock = products?.map(({ batches: [first], usable }) => ({
    ...first,
    current_stock: usable,
  }));
  const picked = products?.find(({ batches }) =>
    batches.some((batch) => batch.id === value.medication_id)
  );

  const change = (patch: Partial<PrescriptionDraft>) => {
    const next = { ...value, ...patch };
    // A quantity the doctor typed stays; one that was worked out follows the directions.
    if (!('quantity' in patch) && (value.quantity ?? null) === quantityFor(value)) {
      next.quantity = quantityFor(next);
    }
    onChange(next);
  };

  const directions = plainDirections({ ...value, duration: tidyDuration(value.duration) });

  return (
    <div className="space-y-4">
      <MedicineName
        value={value.medication_name}
        stock={stock ?? []}
        error={errors.medication_name}
        hasSafetyIssue={hasSafetyIssue}
        hint={
          picked
            ? picked.usable > 0
              ? `${picked.usable} in stock`
              : 'Out of stock. The patient may have to buy it elsewhere.'
            : stock && value.medication_name.trim()
              ? "Not chosen from the hospital's list. The patient may have to buy it elsewhere."
              : "Type a name. Matches from the hospital's list appear below."
        }
        onType={(medication_name) => change({ medication_name, medication_id: null })}
        onPick={(medicine) =>
          change({ medication_name: medicineLabel(medicine), medication_id: medicine.id })
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Choice
          label="Dose"
          placeholder="Dosage"
          value={value.dosage}
          error={errors.dosage}
          options={usualDoses(picked?.batches[0].form)}
          onChange={(dosage) => change({ dosage })}
        />
        <Choice
          label="How often"
          placeholder="Frequency"
          value={value.frequency}
          error={errors.frequency}
          options={FREQUENCIES}
          onChange={(frequency) => change({ frequency })}
        />
        <div className="grid grid-cols-2 items-start gap-4">
          <Choice
            label="For how many days"
            placeholder="Duration"
            inputMode="numeric"
            value={value.duration}
            onChange={(duration) => change({ duration })}
            onBlur={() => change({ duration: tidyDuration(value.duration) })}
          />
          <Choice
            label="Quantity"
            inputMode="numeric"
            value={value.quantity ? String(value.quantity) : ''}
            onChange={(text) => change({ quantity: Number.parseInt(text, 10) || null })}
          />
        </div>
        <Choice
          label="Instructions (optional)"
          value={value.instructions}
          options={FOOD}
          onChange={(instructions) => change({ instructions })}
        />
      </div>

      <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
        {directions && (
          <>
            The patient reads: <span className="text-foreground">{directions}</span>
          </>
        )}
      </p>
    </div>
  );
}

function Choice({
  label,
  value,
  onChange,
  options = [],
  error,
  ...input
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Usual answers, one tap each. Anything else can be typed. */
  options?: readonly string[];
  error?: string;
  placeholder?: string;
  inputMode?: 'numeric';
  onBlur?: () => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {options.length > 0 && (
        <div role="group" aria-label={`${label}: usual answers`} className="flex flex-wrap gap-1.5">
          {options.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant="outline"
              className="aria-pressed:border-primary aria-pressed:bg-primary-subtle aria-pressed:text-primary"
              aria-pressed={value === option}
              onClick={() => onChange(option)}
            >
              {option}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

const MOST_MATCHES = 8;

function MedicineName({
  value,
  stock,
  hint,
  error,
  hasSafetyIssue,
  onType,
  onPick,
}: {
  value: string;
  stock: readonly StockMedicine[];
  hint: ReactNode;
  error?: string;
  hasSafetyIssue: boolean;
  onType: (name: string) => void;
  onPick: (medicine: StockMedicine) => void;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const words = value.toLowerCase().split(/\s+/).filter(Boolean);
  const matches =
    isOpen && words.length > 0
      ? stock
          .filter((medicine) => {
            const text = `${medicineLabel(medicine)} ${medicine.generic_name ?? ''}`.toLowerCase();
            return words.every((word) => text.includes(word));
          })
          .slice(0, MOST_MATCHES)
      : [];

  const pick = (medicine: StockMedicine) => {
    onPick(medicine);
    setIsOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (matches.length === 0) return;
    if (event.key === 'ArrowDown') setActive((now) => Math.min(now + 1, matches.length - 1));
    else if (event.key === 'ArrowUp') setActive((now) => Math.max(now - 1, -1));
    else if (event.key === 'Enter' && !event.ctrlKey && matches[active]) pick(matches[active]);
    else if (event.key === 'Escape') setIsOpen(false);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Medicine</Label>
      <Input
        id={id}
        role="combobox"
        autoComplete="off"
        placeholder="Medication"
        value={value}
        aria-expanded={matches.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={matches[active] ? `${id}-${active}` : undefined}
        aria-invalid={Boolean(error) || hasSafetyIssue || undefined}
        aria-describedby={error ? `${id}-error` : `${id}-hint`}
        onChange={(event) => {
          onType(event.target.value);
          setIsOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        // Long enough for a tap on a match to land first.
        onBlur={() => setTimeout(() => setIsOpen(false), 150)}
      />
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Medicines in the hospital"
        hidden={matches.length === 0}
        className="max-h-72 divide-y overflow-y-auto rounded-lg border"
      >
        {matches.map((medicine, index) => (
          <li
            key={medicine.id}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(medicine)}
            className={cn(
              'flex min-h-11 cursor-default flex-wrap items-center justify-between gap-x-4 px-3 py-2 text-sm hover:bg-accent',
              index === active && 'bg-accent'
            )}
          >
            <span className="font-medium">{medicineLabel(medicine)}</span>
            <span className="text-muted-foreground">
              {medicine.current_stock > 0 ? `${medicine.current_stock} in stock` : 'Out of stock'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
